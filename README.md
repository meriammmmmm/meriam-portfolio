# Meriam Mhadhbi, portfolio

React 19, TypeScript, Vite and three.js.

    npm install
    npm run dev      # local site
    npm run build    # production build in dist/

## Before you deploy

Copy your CV to `public/Meriam-Mhadhbi-CV.pdf`. The Resume and Download CV links point to it.

Vercel detects Vite by itself. `vercel.json` keeps old addresses such as `/about` and `/project/annodoc` working.

## Where things are

- `src/content/projects.json`: the projects, their links and stacks
- `src/content/en.json`, `fr.json`, `ar.json`: all text, one file per language
- `src/content.ts`: light colour of each project, skills, contact links
- `public/work/<slug>.webp`: project screens, 1024 x 539
- `src/theme.ts`: interface colours, dark and light, and the light of each section
- `src/Hero.tsx`: the words of the opening screen and its typed role
- `src/hero3d.ts`: the 3D scene beside them. Edit `CODE` for the code window and `GLYPHS` for the blocks
- `src/stage.ts`: the 3D stage. `form()` holds the five formations

To add a project: add it to `projects.json`, add its text to the three language files, add its glow in `content.ts` and its screen in `public/work/`.
