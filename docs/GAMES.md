# Interactive mini-games

Three overlay widgets that make viewers part of the show. They are **hidden by default** — turn them on in the [editor](EDITOR.md) (👁 in the widget list) and place them wherever you like. Game logic runs on the server (tested), the overlay only draws it.

## Boss battle

A boss with an HP bar fights your audience.

- **Gifts** deal big damage (`coins × damage per coin`), **likes** deal small damage.
- Floating damage numbers show *who* hit and how hard; hits above 10% of the boss's HP are **critical** (shake + gold number + sound).
- When the HP reaches 0 a "boss defeated" popup names the player who landed the **last hit**, and the next boss appears with more HP.
- The top 3 damage dealers of the current boss are listed under the bar.

Settings (Panel → Settings): boss names (comma-separated, used in order and repeated), first boss HP, HP growth per level (%), damage per coin, damage per like (0 turns likes off).

## Team tug-of-war

Two teams pull a bar toward their side.

- Viewers join a team by typing a command **derived from the team name** — team "Merah" → `!merah`, "Tim Naga" → `!timnaga`. Viewers can switch teams by typing the other command.
- Likes and gifts from a team's members push the bar. Viewers without a team are neutral.
- A round ends when the bar reaches an end, or when the optional round timer runs out (the leader wins; equal = draw). A winner popup appears, wins are counted, and a new round starts after 8 seconds.

Settings: team names, round length (seconds, 0 = no timer), push power (1–10). Colours and which hints to show are widget options in the editor.

## Coin jar

Every gift drops coins into a glass jar with real stacking physics.

- Coin size and colour show the gift's value: bronze (small), silver, gold, and a big blue gem for expensive gifts (≥ 500 coins each).
- The total number of coins is shown under the jar. Reloading the overlay restores a filled jar.
- The physics is a small position-based solver (`public/assets/jar-physics.js`, no library, unit-tested) that stays under ~0.5 ms per frame with 120 coins. *Maks. koin terlihat* caps how many coins are simulated.

## Panel tools

Panel → **Mini-game interaktif** has test buttons (boss hit, push each team, new round, drop coins, big coin) and reset buttons, so you can try everything without going live — or run `npm run demo` to see all three react to fake viewers.

## Resets

All three reset automatically when a **new live** starts (a new TikTok room). Reconnecting to the same live keeps the state.
