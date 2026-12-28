# Munchkin Counter

A one-screen tabletop counter for Munchkin. Every player stays visible at once: Level, Gear, Strength, Race, Class, Gender, Battle, and Died. A d6 sits on the same screen for Run Away rolls.

## Play

- Level starts at 1. Gear starts at 0 and can go negative.
- Strength always equals Level + Gear + a temporary combat modifier, and it updates as soon as Level, Gear, or the modifier changes. The Strength arrows change only that modifier. A non-zero modifier shows as a bold `+2` / `-2` badge, with a Reset button above the Strength down arrow that returns Strength to Level + Gear.
- The die has a compact +/- modifier. Run Away succeeds when `roll + modifier >= 5`, so a +2 bonus lets a 3 escape.
- Died resets Gear and combat mods, keeps Level / Race / Class / Gender, and can be undone.
- Battle Mode opens from the top-bar Battle button or from a player's card. It compares Munchkin Strength (fighter + optional helper + bonus) against one or more monsters, applies the Warrior tie rule, and can award levels, roll Run Away, or apply Died.
- Finish / Save Game stores the result. History keeps wins and past tables across days.

The current game autosaves on this device and syncs to the table code when the online store is available.

The table layout is built for iPad mini in landscape and portrait: up to 6 players stay on one screen with no page scrolling. Standalone Add-to-Home-Screen mode, detected with `navigator.standalone` as well as `display-mode: standalone`, keeps the title and top buttons below the iPadOS status bar and multitasking dots, including when the reported top inset is 0.

## Develop

```bash
npm install
npm test
npm run build
npx wrangler dev
```
