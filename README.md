# TTRPG Standee Maker

A browser-only tool for creating printable front-and-back character standees for tabletop RPGs.

## GitHub Pages

This repository is ready to publish from the repository root.

1. Create a GitHub repository.
2. Upload `index.html`, `styles.css`, `app.js`, and `.nojekyll` to the repository root.
3. Open **Settings → Pages**.
4. Under **Build and deployment**, choose **Deploy from a branch**.
5. Select the `main` branch and `/ (root)`.
6. Save.

The site will be available at:

`https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/`

## Project structure

```text
/
├── index.html
├── styles.css
├── app.js
├── .nojekyll
└── README.md
```

All application paths are relative (`./styles.css` and `./app.js`), so the app works both at a GitHub Pages project URL and at a custom domain.

## Privacy

Character images are read and processed locally in the browser. The current application does not upload images to a server.
