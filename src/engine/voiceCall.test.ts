import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVoiceCallSystemDirective,
  cleanTextForSpeech,
  computeAudioRms,
  DEFAULT_VOICE_CALL_SETTINGS,
  formatCallDuration,
  SentenceStreamChunker,
} from './voiceCall';

test('cleanTextForSpeech strips think blocks, markdown, and optional stage directions', () => {
  const raw =
    '<think>Check tone first.</think> *Aria adjusts her spectacles.* "Hold on, **Rowan**—the tide clock just stopped!"';

  const dialogueOnly = cleanTextForSpeech(raw, true);
  assert.equal(dialogueOnly, 'Hold on, Rowan—the tide clock just stopped!');

  const withActions = cleanTextForSpeech(raw, false);
  assert.equal(
    withActions,
    'Aria adjusts her spectacles. Hold on, Rowan—the tide clock just stopped!'
  );
});

test('SentenceStreamChunker emits complete sentences incrementally from streaming Ollama tokens', () => {
  const chunker = new SentenceStreamChunker(true);

  const tokens = [
    '<think>thinking quietly</think>',
    '*leans closer* ',
    '"Mr. ',
    'Vance left ',
    'a chart here. ',
    'Do you ',
    'hear the foghorn? ',
    'Stay by the door',
  ];

  let acc = '';
  const emitted: string[] = [];
  for (const tok of tokens) {
    acc += tok;
    emitted.push(...chunker.pushAccumulated(acc));
  }

  // "Mr." must NOT prematurely split; first sentence should emit intact!
  assert.equal(emitted.length, 2);
  assert.equal(emitted[0], 'Mr. Vance left a chart here.');
  assert.equal(emitted[1], 'Do you hear the foghorn?');

  const tail = chunker.flush();
  assert.deepEqual(tail, ['Stay by the door']);
});

test('Voice call directive, RMS metering, and duration formatting work deterministically', () => {
  const directive = buildVoiceCallSystemDirective('Aria Vance', 'Rowan', {
    ...DEFAULT_VOICE_CALL_SETTINGS,
    responseStyle: 'concise',
  });
  assert.ok(directive.includes('LIVE VOICE CALL WITH Rowan'));
  assert.ok(directive.includes('1-2 crisp spoken sentences'));

  const silence = new Uint8Array(64).fill(128);
  assert.equal(computeAudioRms(silence), 0);

  const loud = new Uint8Array(64).fill(220);
  assert.ok(computeAudioRms(loud) > 0.5);

  assert.equal(formatCallDuration(0), '00:00');
  assert.equal(formatCallDuration(125), '02:05');
});
