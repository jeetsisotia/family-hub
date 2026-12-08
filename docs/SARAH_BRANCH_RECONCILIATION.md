# A01 branch reconciliation

Snapshot taken 8 December 2026 against the Build 269 production commit `ee3489054dbaa4a329c819ea30eecf915f8fd49e`. This inventory covers all 138 remote branch heads and 34 open pull requests at capture. The heads are retained on the remote.

The ahead column counts all branch commits outside production. The unmatched column counts branch-side non-merge commits after Git's patch-equivalence comparison with production. A differing tree is retained for review even when all its non-merge commits have equivalents. A nonzero count calls for a diff and compatibility review before selecting changes for integration. No branch retirement is proposed.

- 1 active integration
- 18 ancestor of production
- 34 differing tree; inspect merges or reversions
- 13 preserve; separate dependency candidate
- 70 preserve; unpaired commits require review
- 1 preserve; unrelated history
- 1 production baseline

| Branch | Head | Merge base | Ahead | Unmatched | Open PR | Disposition |
|---|---|---|---:|---:|---|---|
| `audit/sarah-zero-cost-inventory-20261202` | `926a043e441ede38431a6245234a1385442d0bd2` | `8f9de130957961104af3fe951c8217cc5b4ba4bf` | 9 | 9 | — | preserve; unpaired commits require review |
| `backup/before-v2-2026-11-26` | `96768840bae3ca66fa034610558f548b9ddfd0c5` | `96768840bae3ca66fa034610558f548b9ddfd0c5` | 0 | 0 | — | ancestor of production |
| `backup/v2.0-before-phase1` | `3cb30fb5f40ad28c0ec94441013732e7f25ba9dc` | `3cb30fb5f40ad28c0ec94441013732e7f25ba9dc` | 0 | 0 | — | ancestor of production |
| `chore/untrack-artifacts` | `f4fcd9e3c49a8004ab0366110c57f8bceb02c2b3` | `f4fcd9e3c49a8004ab0366110c57f8bceb02c2b3` | 0 | 0 | — | ancestor of production |
| `ci/optimise-android-build` | `5534d2b818df12d098fc276800798c1076262c1d` | `1fbcb32ad4e85e6a04eda42bf03e901d961ececa` | 2 | 2 | 17 | preserve; unpaired commits require review |
| `codex/sarah-ai-ci-audit-2026-11-30` | `1107d2bec40ed9ce8e52c5f6d150f89d9036c593` | `cda43f32a4d92ec1da6f81cacc18841a65834303` | 5 | 5 | 13 | preserve; unpaired commits require review |
| `cost/owner-evidence-20261203` | `17f6547a8d602d8a2fe06da4157f7f4317578153` | `17f6547a8d602d8a2fe06da4157f7f4317578153` | 0 | 0 | — | ancestor of production |
| `demo-screenshots` | `4db2400ccee62e09631326aa0bbcf3303fa29f4a` | `—` | 1 | 1 | — | preserve; unrelated history |
| `dependabot/github_actions/actions/configure-pages-6.0.0` | `5edf99b71f1becb24cd28ac384049fef3b7cdb28` | `ee3489054dbaa4a329c819ea30eecf915f8fd49e` | 1 | 1 | 30 | preserve; separate dependency candidate |
| `dependabot/github_actions/actions/deploy-pages-5.0.1` | `47da7ec86b1563dc852be12e9104feeae2267bdb` | `ee3489054dbaa4a329c819ea30eecf915f8fd49e` | 1 | 1 | 34 | preserve; separate dependency candidate |
| `dependabot/github_actions/actions/download-artifact-8.0.2` | `8b82d6b49cdcfafe9b9cc168bc08af9a75ec2c21` | `ee3489054dbaa4a329c819ea30eecf915f8fd49e` | 1 | 1 | 32 | preserve; separate dependency candidate |
| `dependabot/github_actions/actions/upload-artifact-7.0.2` | `d38f45a3f514782e435706e1e106ba4db904874a` | `ee3489054dbaa4a329c819ea30eecf915f8fd49e` | 1 | 1 | 178 | preserve; separate dependency candidate |
| `dependabot/github_actions/github/codeql-action/analyze-915412ff23e8b7659517e607487dbeae018f2934` | `7a8c5a8c25bacf5ff6025df9994c3f11a42eee18` | `ee3489054dbaa4a329c819ea30eecf915f8fd49e` | 1 | 1 | 27 | preserve; separate dependency candidate |
| `dependabot/gradle/androidx.health.connect-connect-client-1.2.0-alpha06` | `b5c572af76a5c83b6df350b6dc92134b743fddc7` | `076bc7acfd001f22016c1e2b2f8f78ae53c554ef` | 1 | 1 | 29 | preserve; separate dependency candidate |
| `dependabot/gradle/androidx.hilt-hilt-navigation-compose-1.4.0` | `5f2d2ad3181d5f9b8e2943446e7ab54043a5702c` | `076bc7acfd001f22016c1e2b2f8f78ae53c554ef` | 1 | 1 | 28 | preserve; separate dependency candidate |
| `dependabot/gradle/com.google.devtools.ksp-2.3.14` | `1eb1522b47d589fdc88a407aee8c78ba2f21abb9` | `076bc7acfd001f22016c1e2b2f8f78ae53c554ef` | 1 | 1 | 33 | preserve; separate dependency candidate |
| `dependabot/gradle/com.google.gms.google-services-4.6.0` | `04863edfccfe7140cdbbfd86a9420de9def846af` | `076bc7acfd001f22016c1e2b2f8f78ae53c554ef` | 1 | 1 | 31 | preserve; separate dependency candidate |
| `dependabot/gradle/org.jetbrains.kotlinx-kotlinx-coroutines-play-services-1.11.0` | `79b5b8619458743d05fc32cdb26a037e0047717e` | `076bc7acfd001f22016c1e2b2f8f78ae53c554ef` | 1 | 1 | 35 | preserve; separate dependency candidate |
| `dependabot/npm_and_yarn/firebase/rules-test/firebase-13.4.0` | `779ad82fcabc2f270594e895de99c653d89b5c6a` | `97c6f15e642815cf9d49cf7136ac4e759be637b6` | 1 | 1 | 36 | preserve; separate dependency candidate |
| `dependabot/npm_and_yarn/firebase/rules-test/firebase-tools-15.38.1` | `4baf5679886a10c5a7b95f1e9d1be35858a5e91d` | `31e3458b11d71bf86ffcbbc2ded0fd4961f7c66a` | 1 | 1 | 179 | preserve; separate dependency candidate |
| `dependabot/npm_and_yarn/firebase/rules-test/firebase/rules-unit-testing-6.0.0` | `4bc6f276e51f8697bf79ed3b67ab450a8dddf749` | `97c6f15e642815cf9d49cf7136ac4e759be637b6` | 1 | 1 | 37 | preserve; separate dependency candidate |
| `docs/capability-matrix` | `52d06c3a44986ee4e8e29ad5c4638860a32b00eb` | `8bcfe9fbf04fd61ec8b3dbf6cd6870a8bca7e734` | 4 | 1 | — | preserve; unpaired commits require review |
| `docs/cycle2` | `6d7898a2a59c5fafcdec50ee70590a09a7355e04` | `a524a0ca333fef26a46af9f7ecd41ccf1d43eff6` | 1 | 0 | — | differing tree; inspect merges or reversions |
| `docs/cycle3` | `678035a855ab6046e5b558bf8f8b90121fd47565` | `c44f02d27aaf0d057a1a39902dec0c3b3792b6a6` | 1 | 0 | — | differing tree; inspect merges or reversions |
| `docs/family-readiness-gaps-20261203` | `c6b888ab8c18d5c12f2661e0e06b9745968b4ecd` | `84efa77ceed2900dd5a2df13746a134055b5ce9d` | 7 | 7 | 115 | preserve; unpaired commits require review |
| `docs/independent-product-review-20261207` | `b06577a72539525892eff7c78e390d84cb268f63` | `31e3458b11d71bf86ffcbbc2ded0fd4961f7c66a` | 1 | 1 | 176 | preserve; unpaired commits require review |
| `docs/master-spec` | `ed3336e88eff6723fca41c3707ad726dfe7d7341` | `97c6f15e642815cf9d49cf7136ac4e759be637b6` | 3 | 2 | — | preserve; unpaired commits require review |
| `docs/release-244` | `423af7e3eb988cd574dff0ea7e3c1aa5bb4356d2` | `5ba9ed74259721a7c3334763cb1ccec1bca4a2b7` | 1 | 0 | — | differing tree; inspect merges or reversions |
| `docs/sarah-ai-personal-os-blueprint` | `2ddd46ab6ebb95c19014f06aa88ebfab1bff22cc` | `1fbcb32ad4e85e6a04eda42bf03e901d961ececa` | 1 | 1 | 20 | preserve; unpaired commits require review |
| `docs/sarah-v9-hark-pro-parity-20261202` | `766087329a6360cf246218f23fab6e3125ec3105` | `84efa77ceed2900dd5a2df13746a134055b5ce9d` | 7 | 7 | 89 | preserve; unpaired commits require review |
| `docs/security-upgrade-accuracy-20261201` | `586e793e8d4a541049af114df42312d33893e936` | `4566a90943acc68fbe721386ff431e9fbafd41ac` | 2 | 1 | 57 | preserve; unpaired commits require review |
| `docs/trackers-cycle1` | `c9631d65ff70dd68e507c93375d2ef03e7bfe54d` | `83944c3110fdba9ca6ddb6cc95ea4cbb6b04ae3c` | 1 | 0 | — | differing tree; inspect merges or reversions |
| `docs/uat244-requirements-tracker` | `75d8476eb68d2892c618473962eeac4b33c1de6c` | `4d41e2e115cf191b7c8acc5b7f06926e22e1f2fb` | 3 | 2 | — | preserve; unpaired commits require review |
| `evidence/sarah-ai-214-web-final-20261201` | `a29278330da2494be1752a421fab4a294b5b5b6b` | `0094f11fd60d8bbc911dc1919071e9e8bab28742` | 1 | 1 | — | preserve; unpaired commits require review |
| `feat/agent-hub` | `028afbc37ffcfe34018bd70bf9425206e5cf7cc5` | `8f1a5bcf83d9c0685b0f21911626c87909fc8e9e` | 4 | 2 | — | preserve; unpaired commits require review |
| `feat/ai-home-inputs` | `082e0d0f1b10a8485ab089ad7b8bc59b5085dff2` | `47a5fe76f096de9ff31796ded7a6315754caa3e3` | 2 | 0 | — | differing tree; inspect merges or reversions |
| `feat/category-merge` | `5d529a919c9e4a2e70915d15e9ea6ee4e33b114b` | `4bdf2ab573bf5a1c8698ba664780781f207e5720` | 3 | 0 | — | differing tree; inspect merges or reversions |
| `feat/gif-picker-animate` | `aa4e7b21f4d8e67b59db7a17f8f982bc7f054166` | `682539bfc32292d52e8bd195e4c97d243aea46ce` | 3 | 0 | — | differing tree; inspect merges or reversions |
| `feat/instant-push` | `0998a5ae89e8aeb20c7ba4051640d1260dfd13ea` | `780d01ae4ad97e2c403b86497151f00dc2d142fe` | 3 | 3 | — | preserve; unpaired commits require review |
| `feat/meeting-docx` | `e679a6b49ab0f29fea4659672a950b5864686126` | `73c12fefa68db888695cb6b86cd45ca080da0849` | 1 | 0 | — | differing tree; inspect merges or reversions |
| `feat/push-on` | `87e144662cb1921be1c1b3ab8ba88e3b3e728731` | `b450b5e186807254364bd0f4b965e7afd118179d` | 1 | 0 | — | differing tree; inspect merges or reversions |
| `feat/task-states` | `8910d47ac37091ec84b5dd378d4a094f2a832d02` | `ae868e4b265db5a0cc8ed41ca52dc95eb909c9c1` | 1 | 0 | — | differing tree; inspect merges or reversions |
| `feat/task-summary-phone` | `2ef35939e51daa68d70eb1de8a8389a05ba66bf5` | `88c0d9c9cb7c4dd66b0693d615dabe70625b8571` | 1 | 0 | — | differing tree; inspect merges or reversions |
| `feat/task-summary-sync` | `ca1812490c40a07aa0b7f589e1b284f13997585b` | `6839df2c4942ce506aa1b2b443660d03409aea3f` | 1 | 0 | — | differing tree; inspect merges or reversions |
| `feat/theme-choice-compact` | `77df80eeaf926c1fa6372d214c705caaf2b3abdf` | `77df80eeaf926c1fa6372d214c705caaf2b3abdf` | 0 | 0 | — | ancestor of production |
| `feat/tutorial-whats-new` | `4c730fa1710699b92eb4e850f9eff4ba04594452` | `730a333575fe537bfde312675b39a8335c2e97a7` | 3 | 3 | — | preserve; unpaired commits require review |
| `feat/web-ai-attach` | `bfd72e5d878ce893ac2d9ee18e2821a5ba7acc82` | `d86b7b8d17634c463ed7015bc7f80b17537e455a` | 2 | 2 | — | preserve; unpaired commits require review |
| `feat/web-ai-stream` | `9c2e7a0340a8da283927128315202ced5d8f5853` | `7a03f9d0fe7f191aeb96d06b27e77c19ed91598c` | 2 | 2 | — | preserve; unpaired commits require review |
| `feat/web-calendar-v2` | `20e2a53275f60745ac78857a375a7b21383dd3fd` | `ea508e194375b18bf2af406a0cac030617f9c938` | 4 | 2 | — | preserve; unpaired commits require review |
| `feat/web-category-merge-2` | `2762f835a0102ca2aebcbaf721773d9534cea265` | `344ba17452883c1259358d29ff6f7e8529f11cf3` | 1 | 0 | — | differing tree; inspect merges or reversions |
| `feat/web-connectors` | `814349772419f5662f4af010dc4253a1fa8fb43a` | `43f0d5daa76703e030028c3732a659a9bb827f67` | 2 | 2 | — | preserve; unpaired commits require review |
| `feat/web-family-timeline` | `7f82aebbeff7e101d7996c3aac094e20eed2390e` | `1f71fe4b4ae5e632446a3838e84afc0b77d11f74` | 1 | 0 | — | differing tree; inspect merges or reversions |
| `feat/web-free-providers` | `54e67981ebb39728c512c140f7b0b13ddf01da2e` | `6b2437c196d7e2ecdb824d18d45e7df48aa91d2e` | 1 | 0 | — | differing tree; inspect merges or reversions |
| `feat/web-shopping` | `4ed9bca1ab728021dbaf12f83040f87ced381855` | `31e2e46950ea1bfbfb5f91e7ea2a08061a50a31f` | 1 | 0 | — | differing tree; inspect merges or reversions |
| `feat/web-task-centre` | `70846bb25251315eda7d0ac2bbbf0b9300387654` | `57369e38756a5b171622fe69b1589958cdc95557` | 1 | 0 | — | differing tree; inspect merges or reversions |
| `feat/web-task-centre-ui` | `bad19ab7b33b1dc61d529b9572d0cabd65fb56f1` | `3ec5f174643dfb3f96ef0eb2d850c9374a8c6b3b` | 1 | 0 | — | differing tree; inspect merges or reversions |
| `feat/you-vs-apphub` | `c7be6c40c012f1b80c7656469ad623ff534eb806` | `8c629ede0f2b604f2ae370a7dfb688ebb8043f9b` | 3 | 3 | — | preserve; unpaired commits require review |
| `feature/agent-resume-and-compact-panel` | `3b04430fc05a01ce1861fa6985c8b47b438302a9` | `1fbcb32ad4e85e6a04eda42bf03e901d961ececa` | 2 | 2 | 18 | preserve; unpaired commits require review |
| `feature/blueprint-local-media-gps-20261201` | `3db333e2cb06103ee5bdd98ea5ee9065c5108d6b` | `30c8505907f6799759e97f03837f8389eb0b6442` | 4 | 3 | — | preserve; unpaired commits require review |
| `feature/blueprint-offline-hiit-20261201` | `10fa6807d1ca6a9943d6f5e2c5b2bf280878e29f` | `0094f11fd60d8bbc911dc1919071e9e8bab28742` | 9 | 7 | — | preserve; unpaired commits require review |
| `feature/browser-agent-job-workflows` | `7f24e2c710a04b94d263070226d3632af955923b` | `1fbcb32ad4e85e6a04eda42bf03e901d961ececa` | 24 | 24 | 19 | preserve; unpaired commits require review |
| `feature/fixed-page-themes-web-android-20261203` | `381e7fdd74e62109096a8c2ed1bbe43225deb561` | `381e7fdd74e62109096a8c2ed1bbe43225deb561` | 0 | 0 | — | ancestor of production |
| `feature/legal-policies-disclaimers-20261202` | `15e8760755d3c3f355c3d376a2e56f01a2f22fcb` | `ae7dade68452372b668c5e97376affd85258e87a` | 3 | 3 | — | preserve; unpaired commits require review |
| `feature/office-offline-unit-converter-r3` | `fb0f61b578da9d03a0f8c028393d91c2c01da19f` | `15ac85783fb9a554081e5784bf8542d372ebdba4` | 1 | 1 | — | preserve; unpaired commits require review |
| `feature/posthog-privacy-first-telemetry` | `602c004701d75852be0417cf5b5a80114280df85` | `4b953fd3f9d5ca8aa43b847ca61215f6752a4b7b` | 9 | 8 | 117 | preserve; unpaired commits require review |
| `feature/sarah-agent-lifecycle-20261202` | `8aef4a48936dcb21b95c419bb30528672ba7d654` | `fd9cf02c16c5be6daa90c7d3cd8b845798148bee` | 6 | 6 | — | preserve; unpaired commits require review |
| `feature/sarah-ai-agent-store-isolation` | `ec3699771c2f339683e167de65f0f0b8d9c572ce` | `ec3699771c2f339683e167de65f0f0b8d9c572ce` | 0 | 0 | — | ancestor of production |
| `feature/sarah-ai-chat-browser-handoff` | `fe01f8d6db7c145b0050e3ef3c9e986ccfe69630` | `1fbcb32ad4e85e6a04eda42bf03e901d961ececa` | 26 | 26 | 22 | preserve; unpaired commits require review |
| `feature/sarah-ai-free-only-default-20261202` | `2a3198106912887c4a8d92c04911a79a4f452542` | `2a3198106912887c4a8d92c04911a79a4f452542` | 0 | 0 | — | ancestor of production |
| `feature/sarah-chat-media-emoji-parity-r1` | `c252814c52de3cafbb04f32334ff77817f320772` | `c252814c52de3cafbb04f32334ff77817f320772` | 0 | 0 | — | ancestor of production |
| `feature/sarah-chat-rich-sharing-20261202` | `869c6f76ec54a7eb31f9cdba8da87ba720ead72b` | `413f4851963ecf879f4153750cd441fe10e8a969` | 12 | 12 | — | preserve; unpaired commits require review |
| `feature/sarah-immersive-web-voice-20261202` | `ab00082e33bf0ff4a7b9f68e91c338f06500c89a` | `413f4851963ecf879f4153750cd441fe10e8a969` | 10 | 10 | — | preserve; unpaired commits require review |
| `feature/sarah-link01-occasion-projection-20261203` | `5f1fe9c13e8161d3cc754acd199bebeac7c2fe7d` | `d723f45738df7a38468bfd77b3cc76186f4c3317` | 2 | 0 | — | differing tree; inspect merges or reversions |
| `feature/sarah-link02-fastag-classification-20261203` | `b9405584e257fd793631d468c376589614473669` | `549c05888334463a057c78a73e07eb72e0d88fbc` | 1 | 1 | 110 | preserve; unpaired commits require review |
| `feature/sarah-local-wav-trim-20261202` | `90429d97faeecd830709d4add1fc97ceb80c6c3e` | `fd9cf02c16c5be6daa90c7d3cd8b845798148bee` | 2 | 2 | — | preserve; unpaired commits require review |
| `feature/sarah-master-roadmap-v9-20261202` | `cb906171ddce9e390b123afa34f42c891aab63de` | `ae7dade68452372b668c5e97376affd85258e87a` | 21 | 21 | 67 | preserve; unpaired commits require review |
| `feature/sarah-offline-gst-estimator-20261202` | `5fce54175edd42417244e39753702c1fef975e9c` | `84efa77ceed2900dd5a2df13746a134055b5ce9d` | 6 | 3 | — | preserve; unpaired commits require review |
| `feature/sarah-r2-photo-gps-on-latest-main-20261202` | `62226566eb8def8ceb33a32a73a6bd19e057890d` | `84efa77ceed2900dd5a2df13746a134055b5ce9d` | 11 | 7 | — | preserve; unpaired commits require review |
| `feature/sarah-v9-r1-web-integration-20261202` | `e8f4a8cc6caa1e7b4294bb1db30fcde267a0b43b` | `ae7dade68452372b668c5e97376affd85258e87a` | 28 | 28 | — | preserve; unpaired commits require review |
| `feature/sarah-v9-r2-hiit-clean-base-20261202` | `58222fb52bb8042086fa2e30704b0fd9a8803302` | `c6a200754c7df60db239acecb23bfd02661c80bd` | 22 | 20 | — | preserve; unpaired commits require review |
| `feature/sarah-v9-r2-offline-hiit-20261202` | `9e5074d3e4cb5dd1769ac443fedb9a91b66fbeef` | `ae7dade68452372b668c5e97376affd85258e87a` | 35 | 33 | — | preserve; unpaired commits require review |
| `feature/sarah-v9-r2-photo-gps-20261202` | `5218a57f914bfb1db17ea1936f22982399ca9e5a` | `ae7dade68452372b668c5e97376affd85258e87a` | 39 | 37 | — | preserve; unpaired commits require review |
| `feature/sarah-v9-r2-photo-gps-clean-base-20261202` | `ea52f69303d4c3d67f3548b9327336917be284e8` | `413f4851963ecf879f4153750cd441fe10e8a969` | 12 | 10 | — | preserve; unpaired commits require review |
| `feature/sarah-web-trip-planner` | `f156f69e3fe7394e5c405f796bd999a18d944851` | `1c06b513d87c7e856654d78ba95232fe7899fad7` | 1 | 0 | — | differing tree; inspect merges or reversions |
| `feature/web-parity-and-fixed-layout` | `9863cdf42786d1feb8a5dcfc3c225548924ed855` | `a23a183abb2861ae15bd291e16123f2d68929659` | 14 | 9 | 48 | preserve; unpaired commits require review |
| `fix/174-daily-steps` | `b9218f835564ee7b1daeb4e3d4cf324abeeee250` | `31e3458b11d71bf86ffcbbc2ded0fd4961f7c66a` | 4 | 4 | 175 | preserve; unpaired commits require review |
| `fix/ai-ci-offline-zero-cost` | `357eaeb7fed8daeb15939cb35262e962a836ff08` | `15ac85783fb9a554081e5784bf8542d372ebdba4` | 1 | 1 | — | preserve; unpaired commits require review |
| `fix/android-smoke-verification` | `3d536f138231a7060be0cad3ae2bf2439ca1e1e7` | `1fbcb32ad4e85e6a04eda42bf03e901d961ececa` | 1 | 1 | — | preserve; unpaired commits require review |
| `fix/android9-fresh-capture-retry-20261201` | `6c6811f0e489eecbcfa1b5dfbaaa6d0737655804` | `c2775acfa74a33d2b0f88e7a86e00409331955c0` | 1 | 1 | — | preserve; unpaired commits require review |
| `fix/call-permissions` | `1bc6ff0c160955523dc35b2314e2b42c1e6eef5c` | `65a3310f4418a312259cd672b01c04265c9713c2` | 1 | 0 | — | differing tree; inspect merges or reversions |
| `fix/chat-gif-embed` | `edec5cabb05e5aa437509efda128411732596d6e` | `4b953fd3f9d5ca8aa43b847ca61215f6752a4b7b` | 4 | 4 | — | preserve; unpaired commits require review |
| `fix/contrast` | `89ab0bf949086a506c0dab780302586868f7e16b` | `2ebe4cead053de6cd591d6ae7629bdb4011ad843` | 2 | 0 | — | differing tree; inspect merges or reversions |
| `fix/emi-paid-status` | `098edc886e725a64a42a072cdd555ad609fdd9c5` | `9f5a47b54196623208a28bff26abb7ca3265eaee` | 3 | 0 | — | differing tree; inspect merges or reversions |
| `fix/emoji-picker` | `6bf72dd3126039ed761b1688be5f21027d192575` | `49b3398c8eb58e33474cad5e5641bba1e9b28525` | 4 | 2 | — | preserve; unpaired commits require review |
| `fix/family-local-upgrade-20261203` | `d582515292494b2419f2b699a29ea7427bcbe50d` | `549c05888334463a057c78a73e07eb72e0d88fbc` | 4 | 2 | — | preserve; unpaired commits require review |
| `fix/finance-drilldowns` | `325807dd1483254c14cb8fe56e90968e9e0e7376` | `00fba99b55bac18c9bce539ecac877921f5bb651` | 3 | 0 | — | differing tree; inspect merges or reversions |
| `fix/page-art` | `d1b15de3cef48baf5e5ffdd4ad1e753d1372269e` | `d1b15de3cef48baf5e5ffdd4ad1e753d1372269e` | 0 | 0 | — | ancestor of production |
| `fix/release-notes-all-entries` | `e4f1aa8ddd36a80f4af93d4b42785b2b7f154c6d` | `0b2df7d33c4455e0d65379e052a90bd58e314333` | 1 | 0 | — | differing tree; inspect merges or reversions |
| `fix/rules-test-audit` | `4ff49fbb165883515b6f40cb0d4de4033dd16c6a` | `6cd883b5cb350b92592c529ec0a5a7ae0dbfcc1d` | 1 | 0 | — | differing tree; inspect merges or reversions |
| `fix/sarah-ai-orchestrator-test-alias` | `bc3a342639c9c8eb02cd381958339b78c0a3619a` | `e8ae64cfdcf24bc9f41c116f29487c5d897ea27c` | 3 | 1 | — | preserve; unpaired commits require review |
| `fix/sarah-chat-async-share-scope-20261202` | `28660660456bf067073c6eb9b4003bd90e440e88` | `84efa77ceed2900dd5a2df13746a134055b5ce9d` | 8 | 5 | — | preserve; unpaired commits require review |
| `fix/sarah-cost-review-gate-offline-20261203` | `06d8e7890eab98d1a4bdae0a7047a33bcdc1a209` | `285fa77c8f770e66d76c0408e4a8cbb5cb15e1cf` | 2 | 1 | — | preserve; unpaired commits require review |
| `fix/sarah-native-call-account-isolation-r2` | `e5a6bd0bc856f8959da0fd9a204a6215564db012` | `e5a6bd0bc856f8959da0fd9a204a6215564db012` | 0 | 0 | — | ancestor of production |
| `fix/sarah-r2-hiit-clean-security-20261202` | `7c08bef891918d5992133154a7c77cfa1a2aa8b5` | `413f4851963ecf879f4153750cd441fe10e8a969` | 7 | 5 | — | preserve; unpaired commits require review |
| `fix/sarah-retire-legacy-ai-probe-20261203` | `cae7b14190823a1409006ead1d5f39af0e149ada` | `15ac85783fb9a554081e5784bf8542d372ebdba4` | 2 | 2 | 108 | preserve; unpaired commits require review |
| `fix/staged-cost-coverage-20261203` | `34459192d6205a9ea5420e4174da29d7780e80db` | `549c05888334463a057c78a73e07eb72e0d88fbc` | 4 | 2 | 111 | preserve; unpaired commits require review |
| `fix/status-bar` | `4636d170e26c6089d11d11137443730cfbe6bbd3` | `9a5b378aa14b621ac95fab054ea1250cfffef9d9` | 1 | 0 | — | differing tree; inspect merges or reversions |
| `fix/trip-flight-search` | `55203175f3c70e5966ac849285d871dc1779f72b` | `2b2eef9c7f6980ec5194072607e97d32ff01f672` | 4 | 2 | — | preserve; unpaired commits require review |
| `fix/uat244-agents-travel-jobs-ai` | `13b9430c8a70bce045aa335abebdcba53e383822` | `419615149698e26d4e87da64898f515738be06a0` | 2 | 0 | — | differing tree; inspect merges or reversions |
| `fix/uat244-attach-check` | `1b4d410c269df7fdadb28058537d37f7167a363d` | `376cdbb81e954d6f110913ad3764ef02acfcabb9` | 1 | 0 | — | differing tree; inspect merges or reversions |
| `fix/uat244-chat-media-attachments` | `921f166d4f665446d84c5749a999948478f2f042` | `799f3fce3894668be6fc3b5de452fd5ee8be0619` | 2 | 0 | — | differing tree; inspect merges or reversions |
| `fix/uat244-finance-categories-emi-link` | `3862af2469b2c1c340b548c6691745d1109e5782` | `078cf3c09876d9e076b8532046146f915f997a10` | 2 | 0 | — | differing tree; inspect merges or reversions |
| `fix/uat244-navigation-you-settings-sos` | `85b30696c62f04ba85639d74762571454a1a523b` | `a966013b0418aacbf34de2959836d126a229d1a9` | 3 | 2 | — | preserve; unpaired commits require review |
| `fix/web-ai-stream-fixture` | `f10e074c55d9aaaedba936b92acc0233a35ceeb5` | `f17f1268d9a631be99f0473a95ad64ec045b2ed0` | 2 | 2 | — | preserve; unpaired commits require review |
| `fix/web-call-permissions` | `be2dd157e410f497afaddc9228111b80001ef0ee` | `6adc978a9e4aaa2e86294800be2ddb4d6d2df1c1` | 1 | 1 | — | preserve; unpaired commits require review |
| `fix/web-call-permissions-v2` | `d35ae5e8af0e39fce31a07863719b596fb4c92d2` | `d35ae5e8af0e39fce31a07863719b596fb4c92d2` | 0 | 0 | — | ancestor of production |
| `integrate/113-112` | `29bb7b9763e4940573939d0fb88b5b117a41ed0d` | `29bb7b9763e4940573939d0fb88b5b117a41ed0d` | 0 | 0 | — | ancestor of production |
| `integration/sarah-next` | `027952655657b5c9838cd93e614db0c70197a361` | `ee3489054dbaa4a329c819ea30eecf915f8fd49e` | 1 | 1 | 180 | active integration |
| `integration/sarah-r2-local-20261202` | `ee3c0c8115f96f6f34ff099e8f85d2094da31c1f` | `84efa77ceed2900dd5a2df13746a134055b5ce9d` | 2 | 0 | — | differing tree; inspect merges or reversions |
| `integration/sarah-r2-release-gated-20261202` | `15e85cf7206c6294757037a5dab2a6ab0d9bfeb6` | `285fa77c8f770e66d76c0408e4a8cbb5cb15e1cf` | 1 | 0 | — | differing tree; inspect merges or reversions |
| `integration/sarah-r2-tested-free-modules-20261202` | `c2eb589f982513b2970bb60f656912beb06c3664` | `c2eb589f982513b2970bb60f656912beb06c3664` | 0 | 0 | — | ancestor of production |
| `integration/sarah-r2-verified-rc-20261202` | `4639186c1383e3170b415b9d1988d6e6d10f704a` | `4639186c1383e3170b415b9d1988d6e6d10f704a` | 0 | 0 | — | ancestor of production |
| `main` | `ee3489054dbaa4a329c819ea30eecf915f8fd49e` | `ee3489054dbaa4a329c819ea30eecf915f8fd49e` | 0 | 0 | — | production baseline |
| `planning/hark-axio-cred-parity-20261202` | `aa3e1db3ceaa6204d3b3fd9cbaef38803af6e460` | `0094f11fd60d8bbc911dc1919071e9e8bab28742` | 14 | 14 | — | preserve; unpaired commits require review |
| `qa/keyboard-a11y` | `942e7d2c4ae7b9a767e1316398351cc2414f8f93` | `6adc978a9e4aaa2e86294800be2ddb4d6d2df1c1` | 1 | 0 | — | differing tree; inspect merges or reversions |
| `qa/sarah-roadmap-sequential-20261202` | `f8cd3c706f88b22a095603fffc2d64e025a5601a` | `549c05888334463a057c78a73e07eb72e0d88fbc` | 4 | 2 | 107 | preserve; unpaired commits require review |
| `release/integrated-web-native-20261201` | `165519fa212201ca30772f8d24001b4a6fe38f26` | `165519fa212201ca30772f8d24001b4a6fe38f26` | 0 | 0 | — | ancestor of production |
| `release/signed-aab-play-store` | `5cadb435b38f2a93d197818930936cdae67695a5` | `5cadb435b38f2a93d197818930936cdae67695a5` | 0 | 0 | — | ancestor of production |
| `security/gemini-backend` | `6fc5d14b666dc46b811c953fde62d8e8fbf5cae2` | `0db8c44877b1fb7475213a5fff1e6305f24b6d37` | 11 | 11 | — | preserve; unpaired commits require review |
| `staging/sarah-roadmap-ready-20261202` | `5ac2ee0c05db4dd06c9d4823aada136237bac730` | `549c05888334463a057c78a73e07eb72e0d88fbc` | 3 | 1 | — | preserve; unpaired commits require review |
| `validation/android9-capture-2026-12-01` | `866e94aca4d85848bd61d43dd7085bd729342163` | `2a816a876960128b9a69bd7685d39e150ea6437e` | 1 | 1 | — | preserve; unpaired commits require review |
| `validation/apphub-fixture-2026-12-01` | `5cb74356cce1d52c64d17219e5f2eed801787ce0` | `4a8b7eedfc867707237fb0c50343aa69c8c937d1` | 1 | 1 | — | preserve; unpaired commits require review |
| `validation/pr24-signed-upgrade-2c025c1` | `949c78e78ef3255688df4e9dc41add73c90ccc1a` | `f503d99c8f9303d17c5caf0b8e099667057db785` | 3 | 1 | — | preserve; unpaired commits require review |
| `validation/pr48-security-reconciliation-20261201` | `e29c68acf6be214002c93580cf405e3ba4c6dac8` | `a23a183abb2861ae15bd291e16123f2d68929659` | 15 | 10 | 59 | preserve; unpaired commits require review |
| `work/sarah-ai-browser-agent-launcher` | `e18b3ead22fdcddaf902b31e383dd7bae844564a` | `7b57a6e7690062a624c51247cb12c2d573af226d` | 11 | 10 | — | preserve; unpaired commits require review |
| `work/sarah-ai-browser-task-progress` | `2687fd94d6cae397d515dac96f0c10d3de93d9a9` | `7b57a6e7690062a624c51247cb12c2d573af226d` | 15 | 14 | — | preserve; unpaired commits require review |
| `work/sarah-ai-free-only-routing` | `97a5a4b2583885369ffb2682f25215f14ae5fec8` | `97a5a4b2583885369ffb2682f25215f14ae5fec8` | 0 | 0 | — | ancestor of production |
| `work/sarah-ai-memory-isolation` | `9c8ef275de94babaae1b805ed5b72e5f4ce992d2` | `7b57a6e7690062a624c51247cb12c2d573af226d` | 16 | 15 | 14 | preserve; unpaired commits require review |
