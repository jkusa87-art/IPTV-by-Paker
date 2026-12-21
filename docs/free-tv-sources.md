# Paker Free TV – initial source review (2026-12-21)

The catalog links to the official player, not extracted stream endpoints. No rebroadcast, scraping, altered player, geo-unblocking or DRM bypass. Links are reviewed manually before publication. GitHub catalog updates are data only; the app enforces an HTTPS host allowlist, validates the schema and rejects duplicates and older revisions. The initial catalog does not assert permission for native HLS playback or continuous broadcast uptime. Direct integration requires separate documented permission and real playback tests.

- TVP: https://centruminformacji.tvp.pl/70236739/kanaly-linearne-w-tvp-vod-ulubione-tytuly-caly-czas-na-zywo (free live channels for signed-in viewers).
- Euronews: https://pl.euronews.com/live and https://www.euronews.com/live.
- France 24: official verified YouTube live broadcasts https://www.youtube.com/watch?v=a47ckXKZjxI and https://www.youtube.com/watch?v=HvZt-nh9sGg.
- DW: https://www.youtube.com/channel/UCknLrEdhRCp1aegoMqRaCZg (verified channel with featured live player).
- Sky News: https://news.sky.com/watch-live.
- Al Jazeera: https://www.aljazeera.com/video/live.
- ABC: https://help.abc.net.au/hc/en-us/articles/13845760226831-How-can-I-access-ABC-services-overseas.
- NASA: https://www.nasa.gov/live/ and https://www.nasa.gov/ways-to-watch/ (programming is free, schedules and third-party rights vary).
- European Commission: https://audiovisual.ec.europa.eu/en/about-ebs and https://audiovisual.ec.europa.eu/en/conditions-of-use.

## Automatic catalog (2.3.0)

The approved registry adds candidate language editions documented by Euronews at https://pl.euronews.com/about, and UN Web TV (https://webtv.un.org/; https://www.un.org/en/node/205121). Each Euronews edition is classified under the broadcaster's country (France), not the language's country. The daily job probes only the registered official HTTPS player pages, adds candidates whose pages respond successfully with HTML, and retains existing sources during outages. No arbitrary lists, redirected destinations, extracted streams, or native HLS. HTTP reachability is not a guarantee of broadcast playback, licensing of native playback, or regional availability. A 404/410 means the page is unavailable; other errors and redirects remain unconfirmed. New broadcasters require source review and an app update to approve exact player destinations. The data-only branch is updated automatically; the application refreshes on opening Free TV after 24 hours, or manually, with cached and bundled fallback.
