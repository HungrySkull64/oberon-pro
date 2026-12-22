#!/bin/bash
# FFmpeg on a computer with an "NVIDIA card": x264 stands in for the card's
# encoder. FAKE_CARD says how it behaves: good, none (no card), colours (wrong
# ones), stuck (never answers) or partway (passes the trial, then gives up after 12 frames
# of 1280x720).
# REAL_FFMPEG is the program to run.
args=()
card=
while (($#)); do
  if [[ $1 == h264_nvenc ]]; then
    card=1
    args+=(libx264 -crf 18)
    shift 13 # the name and the card's own settings
  else
    args+=("$1")
    shift
  fi
done
[[ $card ]] || exec "$REAL_FFMPEG" "${args[@]}"
case $FAKE_CARD in
  good) exec "$REAL_FFMPEG" "${args[@]}" ;;
  colours) exec "$REAL_FFMPEG" "${args[@]/#rgba/bgra}" ;;
  stuck) exec sleep 600 ;;
  partway)
    [[ ${args[*]} == *.f32.mp4 ]] && exec "$REAL_FFMPEG" "${args[@]}" # the trial
    head -c $((12 * 1280 * 720 * 4)) | "$REAL_FFMPEG" "${args[@]}"
    ;;
esac
echo "The card stopped working" >&2
exit 1
