//! Windows: FFmpeg in an app container, a sealed room Windows makes for one program. It
//! can use what it is handed when it starts, and none of the person's files, the
//! network, or other programs. Everything `unsafe` about it is here.

use super::{Reader, Wanted, CREATE_NO_WINDOW, STARTING};
use std::ffi::c_void;
use std::fs::File;
use std::io;
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::ptr::{null, null_mut};
use std::sync::OnceLock;
use windows_sys::Win32::Foundation::{SetHandleInformation, HANDLE, HANDLE_FLAG_INHERIT};
use windows_sys::Win32::Security::Isolation::{CreateAppContainerProfile, DeriveAppContainerSidFromAppContainerName};
use windows_sys::Win32::Security::{PSID, SECURITY_CAPABILITIES};
use windows_sys::Win32::System::JobObjects::*;
use windows_sys::Win32::System::Pipes::CreatePipe;
use windows_sys::Win32::System::Threading::*;

/// The room's name for Windows. The uninstaller knows it too (remove.nsh).
const ROOM: &str = "HungrySkullMedia.OberonPro.FFmpeg";
const PIPE_BYTES: u32 = 1 << 20;

pub type Output = File;

/// A running FFmpeg that is stopped when this is dropped.
pub struct Running {
    process: OwnedHandle,
    /// When this goes, also because the app crashed, Windows stops FFmpeg.
    _job: OwnedHandle,
    output: Option<Output>,
}

impl Running {
    pub fn take_output(&mut self) -> Option<Output> {
        self.output.take()
    }

    /// Waits until it is done, and says whether it failed.
    pub fn went_wrong(&mut self) -> bool {
        self.wait() != 0
    }

    /// Waits until it is done, and gives its exit code.
    pub fn wait(&self) -> u32 {
        let mut code = 1;
        // SAFETY: the process is ours and open.
        unsafe {
            WaitForSingleObject(raw(&self.process), INFINITE);
            GetExitCodeProcess(raw(&self.process), &mut code);
        }
        code
    }
}

impl Drop for Running {
    fn drop(&mut self) {
        // SAFETY: the process is ours and open.
        unsafe { TerminateProcess(raw(&self.process), 1) };
        self.wait();
    }
}

/// The room, as Windows knows it. It is made once and never freed.
#[derive(Clone, Copy)]
struct Room(PSID);
// SAFETY: it points at an identity that nobody changes after it is made.
unsafe impl Send for Room {}
unsafe impl Sync for Room {}

pub fn start(cmd: &Reader, file: File, wanted: Wanted) -> io::Result<Running> {
    let (output, end) = pipe()?;
    let nothing = File::options().write(true).open("NUL")?;
    let std = match wanted {
        Wanted::Pictures => [raw(&file), raw(&end), raw(&nothing)],
        Wanted::Words => [raw(&file), raw(&nothing), raw(&end)],
    };
    let (process, job) = run(cmd, std, room(&cmd.ffmpeg))?;
    Ok(Running { process, _job: job, output: Some(output) })
}

/// Runs FFmpeg with this program's own input and output, for `oberon-reader`.
pub fn start_here(cmd: &Reader) -> io::Result<i32> {
    let std = [raw(&io::stdin()), raw(&io::stdout()), raw(&io::stderr())];
    let (process, job) = run(cmd, std, room(&cmd.ffmpeg))?;
    Ok(Running { process, _job: job, output: None }.wait() as i32)
}

/// The room, or none on a computer where FFmpeg can't work in one. That is found out
/// once, before any file is read, so no file can have a say in it.
fn room(ffmpeg: &str) -> Option<Room> {
    static ROOMS: OnceLock<Option<Room>> = OnceLock::new();
    *ROOMS.get_or_init(|| {
        let room = make_room()?;
        let nothing = File::options().read(true).write(true).open("NUL").ok()?;
        let cmd = Reader { ffmpeg: ffmpeg.into(), args: vec!["-version".into()], file: None, background: false };
        let (process, job) = run(&cmd, [raw(&nothing); 3], Some(room)).ok()?;
        let works = Running { process, _job: job, output: None }.wait() == 0;
        works.then_some(room)
    })
}

fn make_room() -> Option<Room> {
    let name = wide(ROOM);
    let mut sid = null_mut();
    // SAFETY: the names end in a zero and outlive the calls, which fill in `sid`.
    unsafe {
        let made = CreateAppContainerProfile(name.as_ptr(), name.as_ptr(), name.as_ptr(), null(), 0, &mut sid);
        // It is there from an earlier time, usually.
        let found = made >= 0 || DeriveAppContainerSidFromAppContainerName(name.as_ptr(), &mut sid) >= 0;
        (found && !sid.is_null()).then_some(Room(sid))
    }
}

/// Starts FFmpeg with these three for its input, output and words, and nothing else of the app's.
fn run(cmd: &Reader, std: [HANDLE; 3], room: Option<Room>) -> io::Result<(OwnedHandle, OwnedHandle)> {
    let job = job()?;
    let mut line = command_line(cmd);
    let program = wide(&cmd.ffmpeg);
    // A bare `ffmpeg` is looked up on the PATH, which only happens without a program.
    let program = if cmd.ffmpeg.contains(['\\', '/']) { program.as_ptr() } else { null() };
    let mut given = std.to_vec();
    given.sort_unstable();
    given.dedup();
    let jobs = [raw(&job)];
    let id = room.map_or(null_mut(), |r| r.0);
    let sealed =
        SECURITY_CAPABILITIES { AppContainerSid: id, Capabilities: null_mut(), CapabilityCount: 0, Reserved: 0 };
    let mut extras = Extras::new(3)?;
    extras.add(PROC_THREAD_ATTRIBUTE_HANDLE_LIST, &given[..])?;
    extras.add(PROC_THREAD_ATTRIBUTE_JOB_LIST, &jobs[..])?;
    if room.is_some() {
        extras.add(PROC_THREAD_ATTRIBUTE_SECURITY_CAPABILITIES, std::slice::from_ref(&sealed))?;
    }
    let priority = if cmd.background { BELOW_NORMAL_PRIORITY_CLASS } else { 0 };
    let flags = EXTENDED_STARTUPINFO_PRESENT | CREATE_NO_WINDOW | priority;

    let _starting = STARTING.read().unwrap_or_else(|e| e.into_inner());
    let _shared = Shared::new(&given)?;
    // SAFETY: everything pointed at lives until the call returns, and the two handles
    // it gives are then ours alone.
    unsafe {
        let mut about: STARTUPINFOEXW = std::mem::zeroed();
        about.StartupInfo.cb = size_of::<STARTUPINFOEXW>() as u32;
        about.StartupInfo.dwFlags = STARTF_USESTDHANDLES;
        [about.StartupInfo.hStdInput, about.StartupInfo.hStdOutput, about.StartupInfo.hStdError] = std;
        about.lpAttributeList = extras.list();
        let mut made: PROCESS_INFORMATION = std::mem::zeroed();
        let info = &about.StartupInfo;
        if CreateProcessW(program, line.as_mut_ptr(), null(), null(), 1, flags, null(), null(), info, &mut made) == 0 {
            return Err(io::Error::last_os_error());
        }
        drop(OwnedHandle::from_raw_handle(made.hThread));
        Ok((OwnedHandle::from_raw_handle(made.hProcess), job))
    }
}

/// A job that holds one program, which ends with it.
fn job() -> io::Result<OwnedHandle> {
    // SAFETY: the handle is checked before it is owned, and `limits` is what the call expects.
    unsafe {
        let job = CreateJobObjectW(null(), null());
        if job.is_null() {
            return Err(io::Error::last_os_error());
        }
        let job = OwnedHandle::from_raw_handle(job);
        let mut limits: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
        limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | JOB_OBJECT_LIMIT_ACTIVE_PROCESS;
        limits.BasicLimitInformation.ActiveProcessLimit = 1;
        let size = size_of_val(&limits) as u32;
        let kind = JobObjectExtendedLimitInformation;
        done(SetInformationJobObject(raw(&job), kind, (&raw const limits).cast(), size))?;
        Ok(job)
    }
}

/// The end to read, and the end for FFmpeg.
fn pipe() -> io::Result<(File, OwnedHandle)> {
    let (mut read, mut write) = (null_mut(), null_mut());
    // SAFETY: the call fills in both handles, which are then ours alone.
    unsafe {
        done(CreatePipe(&mut read, &mut write, null(), PIPE_BYTES))?;
        Ok((File::from_raw_handle(read), OwnedHandle::from_raw_handle(write)))
    }
}

/// Handles a new program can be given, for as long as this lives.
struct Shared<'a>(&'a [HANDLE]);

impl Shared<'_> {
    fn new(handles: &[HANDLE]) -> io::Result<Shared<'_>> {
        let shared = Shared(handles);
        for h in handles {
            // SAFETY: the callers hold these open.
            done(unsafe { SetHandleInformation(*h, HANDLE_FLAG_INHERIT, HANDLE_FLAG_INHERIT) })?;
        }
        Ok(shared)
    }
}

impl Drop for Shared<'_> {
    fn drop(&mut self) {
        for h in self.0 {
            // SAFETY: the callers hold these open.
            unsafe { SetHandleInformation(*h, HANDLE_FLAG_INHERIT, 0) };
        }
    }
}

/// What Windows should know about a new program beyond the usual.
struct Extras(Vec<u64>);

impl Extras {
    fn new(most: u32) -> io::Result<Extras> {
        let mut size = 0;
        // SAFETY: the first call only gives the size, the second fills a list of that size.
        unsafe {
            InitializeProcThreadAttributeList(null_mut(), most, 0, &mut size);
            let mut list = Extras(vec![0; size.div_ceil(8)]);
            done(InitializeProcThreadAttributeList(list.list(), most, 0, &mut size))?;
            Ok(list)
        }
    }

    fn list(&mut self) -> LPPROC_THREAD_ATTRIBUTE_LIST {
        self.0.as_mut_ptr().cast()
    }

    /// `what` must live until the program has started.
    fn add<T>(&mut self, kind: u32, what: &[T]) -> io::Result<()> {
        let (at, size) = (what.as_ptr().cast::<c_void>(), size_of_val(what));
        // SAFETY: `run` keeps what it adds until after the start.
        done(unsafe { UpdateProcThreadAttribute(self.list(), 0, kind as usize, at, size, null_mut(), null()) })
    }
}

/// The program and its words on one line, each quoted the way Windows programs take them apart.
fn command_line(cmd: &Reader) -> Vec<u16> {
    let all: Vec<_> = std::iter::once(&cmd.ffmpeg).chain(&cmd.args).map(|a| quoted(a)).collect();
    wide(&all.join(" "))
}

fn quoted(word: &str) -> String {
    let mut out = String::from('"');
    let mut slashes = 0;
    for c in word.chars() {
        // Slashes count double before a quote.
        if c == '"' {
            out.extend(std::iter::repeat_n('\\', slashes + 1));
        }
        slashes = if c == '\\' { slashes + 1 } else { 0 };
        out.push(c);
    }
    out.extend(std::iter::repeat_n('\\', slashes));
    out.push('"');
    out
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}

fn raw(h: &impl AsRawHandle) -> HANDLE {
    h.as_raw_handle()
}

fn done(ok: i32) -> io::Result<()> {
    if ok == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::quoted;

    #[test]
    fn words_stay_one_word() {
        assert_eq!(quoted("fps=30, trim"), r#""fps=30, trim""#);
        assert_eq!(quoted(r"C:\a b\"), r#""C:\a b\\""#);
        assert_eq!(quoted(r#"a\"b"#), r#""a\\\"b""#);
    }
}
