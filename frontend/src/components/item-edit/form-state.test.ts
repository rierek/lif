import { describe, expect, it } from 'vitest';
import { formState, type FormFacts } from './form-state';

// One case per row of the table "States of the form" (design of the edit form, section 5), in its order.
const calm: FormFacts = { reason: null, saving: false, refused: false, titleEmpty: false, dirty: false, saved: false };
// Everything at once: the row under test must win over every row below it.
const all: Partial<FormFacts> = { saving: true, refused: true, titleEmpty: true, textLoading: true, dirty: true, saved: true };

describe('formState', () => {
  it.each([
    ['item gone with changes', { ...all, reason: 'not-live' }, 'This item is no longer in the list.', true, true],
    ['server refuses writes: Save stays on', { ...all, reason: 'read-only' }, 'The server refuses changes. Save tries again.', false, false],
    ['server down, list stale', { ...all, reason: 'stale' }, 'The list may be out of date. Changes are paused.', true, false],
    ['a save or a status write runs', { ...all, reason: 'conflict' }, 'Saving', true, false],
    ['leaving waits for the answer', { ...all, leaving: true, reason: null }, 'Saving. The form closes after the answer.', true, false],
    ['the save takes unusually long', { ...all, leaving: true, slow: true, reason: null }, 'No answer from the server yet.', true, false],
    ['an earlier save the person left still runs', { ...all, saving: false, reason: 'waiting' }, 'Still waiting for the server.', true, false],
    ['conflict', { ...all, saving: false, reason: 'conflict' }, 'Changed on disk, not saved.', true, true],
    ['the save got no answer', { ...all, saving: false, unanswered: true }, 'No answer from the server.', false, true],
    ['the server refused the save', { ...all, saving: false }, 'Not saved.', false, true],
    ['the save is written and a later step failed', { ...all, saving: false, inPart: true }, 'Saved, but a later step failed.', false, true],
    ['blank title', { titleEmpty: true, textLoading: true, dirty: true, saved: true }, 'The title is empty.', true, false],
    ['the new text on disk still loads', { textLoading: true, dirty: true, saved: true }, 'Loading the current text', true, false],
    ['changes', { dirty: true, saved: true }, 'Not saved', false, false],
    ['just saved by Mod+S', { saved: true }, 'Saved', false, false],
    ['no change', {}, 'No changes', false, false]
  ] as const)('%s', (_, facts, line, saveOff, message) => {
    expect(formState({ ...calm, ...facts })).toEqual({ line, saveOff, message });
  });
});
