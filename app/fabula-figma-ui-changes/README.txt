Fabula: Figma Home + Create integration
=======================================
Unzip into the project root (the folder that contains app/, lib/, package.json), overwriting when asked.

NEW files
  app/figma-ui.css
  app/components/library.tsx       (Home: board library)
  app/components/viewswitcher.tsx  (collapsing top bar)
  app/components/timeline.tsx      (Timeline list)
  app/components/fbtypes.ts

CHANGED files (overwrite)
  app/page.tsx
  app/layout.tsx
  app/components/home.tsx
  app/components/session.tsx

Optional, exact Figma fonts:
  npm i @fontsource/manrope @fontsource/montserrat
  then uncomment the three @fontsource imports at the top of app/layout.tsx

Then: npm run dev
To undo: restore the four CHANGED files from git (or the .bak copies in _before-figma-ui/) and delete the NEW files.
