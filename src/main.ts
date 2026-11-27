import './style.css';
import { HUD } from './ui/HUD';
import { VJEngine } from './visuals/VJEngine';

const canvasRoot = document.getElementById('canvas-root');
if (!canvasRoot) {
  throw new Error('Missing #canvas-root container');
}

let hud: HUD | null = null;
const engine = new VJEngine(canvasRoot, (telemetry) => {
  hud?.updateTelemetry(telemetry);
});

hud = new HUD(engine);
engine.start();
