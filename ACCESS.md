# ACCESS - how Muse can get to The World of Enoch

Written by Hark for Levi, 2026-12-14. No passwords, keys or tokens are in this export, and none are needed to run the app.

| # | Method | What it gives | What Levi does |
|---|---|---|---|
| 1 | This ZIP | Full copy of `main` at 26684e8: source, assets, data, docs, bake and building scripts. Read and edit locally. No live link back. | Download the ZIP from the Hark chat and hand it to Muse. To bring changes back, send Hark the changed files or use method 2. |
| 2a | GitHub, read | The repo https://github.com/rebelvue/world-of-enoch-3d-map is public. Anyone can clone it: `git clone https://github.com/rebelvue/world-of-enoch-3d-map.git`. Tiles repo: https://github.com/rebelvue/enoch-tiles | Nothing. Just give Muse the link. |
| 2b | GitHub, write (recommended) | Muse can push branches and open pull requests; Hark reviews, merges and republishes. | Signed in to GitHub as the owner of `rebelvue`: open the repo -> Settings -> Collaborators (or "Collaborators and teams") -> Add people -> enter Muse's GitHub username or email -> choose role Write -> Add. Muse accepts the email invite. Repeat for `rebelvue/enoch-tiles` if Muse needs to upload tiles. To remove access later: same page -> Remove. |
| 2c | GitHub, fork | Muse forks the public repo and opens pull requests from its fork. No permission needed from Levi. | Nothing; Hark (or Levi) merges the pull request. |
| 3 | Hark Page link | https://hark.com/site/c38fa708-62d3-426e-b65f-e825840d47ac opens the live app. View only: Hark Pages have no edit-permission share link for outside collaborators. | Send the link. |
| 4 | Through Hark | Muse writes changes; Levi pastes or attaches them in the Hark chat; Hark applies, tests and publishes. | Attach files or ZIP in the chat and say "import these into The World of Enoch". |

Notes
- Making the repos private (Levi asked earlier) would cut off method 2a and 2c; Muse would then need method 2b.
- Hark keeps pushing to `main` while the current batch runs (seven module branches plus `main`). Muse should work on its own branch and `git pull --rebase` before pushing.
