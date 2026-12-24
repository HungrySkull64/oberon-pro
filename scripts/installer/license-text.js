'use strict';
// The text on the wizard's license page: a short notice, then the whole LICENSE.
// The page can't show Markdown, so its marks are taken out.
const fs = require('fs');
const path = require('path');

const NOTICE = `OBERON PRO
LICENSE NOTICE

Copyright (c) 2026 HungrySkullMedia. All rights not expressly granted are reserved.

1. License. Oberon Pro (the "Software") is licensed, not sold, under the PolyForm Noncommercial License 1.0.0 with an additional permission, both reproduced in full below. By installing, copying or using the Software, you agree to be bound by its terms.

2. Noncommercial Use, and Videos You Make. You may use the Software to make any videos, for yourself or for others, and earn money from doing so, for example on a monetized channel or in paid work for clients, as the additional permission below says. Otherwise, you may use, copy, modify and distribute the Software solely for noncommercial purposes. Selling the Software, licensing it for a fee, or otherwise exploiting the Software or any copy or derivative work of it for commercial purposes is prohibited without the prior written permission of the copyright holder.

3. Notices. Any copy or derivative work of the Software that you distribute must include this notice and the license below.

4. Content. The Software does not host, provide or endorse any content. You are solely responsible for ensuring that any content you edit or export with the Software is used lawfully.

5. Third-Party Components. FFmpeg, Electron and other components included with the Software are licensed under their own terms, as listed in THIRD_PARTY_NOTICES.md in the folder it is installed in. Nothing in this notice or in the license below limits the rights those terms give you.

6. No Warranty. The Software is provided "as is", without warranty of any kind. To the fullest extent permitted by law, the copyright holder shall not be liable for any damages arising from the use of the Software, including any loss of footage or projects.

In the event of any conflict between this notice and the license below, the license governs.

${'-'.repeat(60)}

`;

const plain = (markdown) =>
  markdown
    .replace(/\[([^\]]+)\]\(#[^)]*\)/g, '$1') // [Section](#section)
    .replace(/<(https?:[^>]+)>/g, '$1')
    .replace(/\*{1,3}([^*]+)\*{1,3}/g, '$1')
    .replace(/^#{1,6} +(.*)$/gm, (_, title) => title.toUpperCase());

// Lines are joined into paragraphs, as the page is narrower than the file.
const joinLines = (text) => text.replace(/([^\n])\n(?=[^\n>])/g, '$1 ').replace(/ {2,}/g, ' ');

function licenseText() {
  const license = fs.readFileSync(path.join(__dirname, '..', '..', 'LICENSE'), 'utf8').replace(/\r\n/g, '\n');
  return NOTICE + joinLines(plain(license));
}

module.exports = { licenseText };
