import './style.css';
import './rulehorror/rulehorror.css';
import { AudioEngine } from './audio/AudioEngine';
import { GameApp } from './core/GameApp';
import { readSave } from './core/Storage';
import { TicketModal } from './ui/TicketModal';
import { Act1FogWindowScene } from './scenes/Act1FogWindowScene';
import { Act2InkTideScene } from './scenes/Act2InkTideScene';
import { Act3RedLineScene } from './scenes/Act3RedLineScene';
import { Act4PerspectiveShaftScene } from './scenes/Act4PerspectiveShaftScene';
import { Act5BreathTuneScene } from './scenes/Act5BreathTuneScene';
import { Act6ExitDoorsScene } from './scenes/Act6ExitDoorsScene';
import { RuleHorrorGame } from './rulehorror/RuleHorrorGame';
import { readRuleHorrorSave } from './rulehorror/RuleHorrorStorage';

const app = document.querySelector<HTMLElement>('#app');
if (!app) throw new Error('Missing game root');

if (new URLSearchParams(location.search).get('mode') === 'classic') {
  document.title = '23:59 末班 · THE LAST TRAIN';
  const saved = readSave();
  const audio = new AudioEngine(saved.muted);
  const scenes = {
    1: Act1FogWindowScene,
    2: Act2InkTideScene,
    3: Act3RedLineScene,
    4: Act4PerspectiveShaftScene,
    5: Act5BreathTuneScene,
    6: Act6ExitDoorsScene,
  };
  const ticket = new TicketModal();
  new GameApp(app, id => new scenes[id](), audio, (ending, stats) => {
    audio.trigger('ticketStamp');
    void ticket.open(ending, stats);
  }, saved);
} else {
  document.title = '零点国运 · 规则怪谈';
  const saved = readRuleHorrorSave();
  const audio = new AudioEngine(saved.muted);
  new RuleHorrorGame(app, audio, saved);
}
