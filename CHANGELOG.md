# Changelog

## 2.6.0

- Endless no longer feels like going back to stage 1. After the last stage the game never slows down, every level
  is faster and harder than the one before (it used to change only every five), and Easy and Normal drift towards Hard.
- Endless brings the mazes back in another order, starting with an advanced one, with new colors on every lap.
- Stages 2 and 3: a ghost that comes back to life at the house no longer dips into the wall above the door.
- An Endless run saved before this version keeps its score, level and lives; if its maze changed, that level starts over.
- Node.js 22 or newer is now required to run the local server, the tests and the build (Node 20 is no longer tested).

## 2.5.0

- Stages 2 to 5 have new mazes. Before, the five mazes were 86% to 99% identical.
- From stage 2 on, the bonus fruit gives a power besides its points: magnet (strawberry), shield (orange),
  speed (apple), or all three (key). Rings around Pac-Man show the time left.
- An unfinished run is saved when you quit or close the page, and **Continue** in the menu picks it up with the
  same score, lives and pellets. Starting a new game over a saved one asks for a second press.

## 2.1.0

- Quitting or restarting from the pause menu no longer leaves the score out of the top 10.
- Ghosts backing off to their corners no longer jump through the corner portals (stages 3 and 5).
- Endless: level 6 is no longer easier than level 5, and the difficulty never stops rising.
- Gamepad: works in the menus and dialogs, and diagonal stick positions follow the stronger axis.
- The first visit uses the browser's language.
- The game pauses when its window loses focus.
- The on-screen D-pad starts off on computers without a touch screen, which makes the board much larger.
- The stage-clear flash went from almost four to two flashes per second (photosensitivity).
- Ghosts waiting in the house no longer sink into its wall.
- Inky's description now says what he does.
- Ghosts flash for a shorter time when the power-up itself is short.
- Tests start the real page and cover the game flow, saving, the gamepad and the mazes.
