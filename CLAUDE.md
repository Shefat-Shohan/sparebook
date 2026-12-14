# Sparebook (Jashore auto parts platform)
Source of truth: `Jashore auto parts platform full plan.md`. Later parts win over earlier ones.

## Skills (installed in .agents/skills): follow when writing code
- laravel-best-practices for apps/api
- vercel-react-best-practices for apps/web
- vercel-react-native-skills for apps/mobile

## Design system
Tokens in packages/ui-tokens use the open-design token schema (reference/open-design/design-systems/*/tokens.css, craft/*.md incl. rtl-and-bidi, accessibility-baseline, state-coverage). No raw hex outside tokens.

## Rules
- Money: integer poisha only (packages/domain). Shared fixtures run in TS and PHP.
- Bangla first; all text via packages/i18n; no italics.
- Never hard-delete documents; every shop row has business_id.
