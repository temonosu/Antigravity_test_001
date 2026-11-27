import './style.css';
import { SkateGame } from './game/SkateGame';
import { SkateHUD } from './ui/SkateHUD';

const root = document.getElementById('canvas-root');
if (!root) {
  throw new Error('Missing #canvas-root element');
}

let hud: SkateHUD | null = null;
const game = new SkateGame(root, (telemetry) => {
  hud?.update(telemetry);
});

hud = new SkateHUD(game);
game.start();
