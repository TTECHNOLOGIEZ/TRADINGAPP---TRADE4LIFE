'use client';
import { REPLAY_EVENT } from './Intro';

export default function ReplayIntro() {
  return (
    <button className="link" onClick={() => window.dispatchEvent(new Event(REPLAY_EVENT))}>
      Replay intro
    </button>
  );
}
