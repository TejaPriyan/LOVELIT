import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LIMITS, blankDoc, newAssetObject, newImageObject, newShapeObject, newTextObject } from '../../shared/scene.ts';
import { approxMeasure } from '../../shared/textlayout.ts';
import type { ProjectDoc } from '../../shared/types.ts';
import { SaveFailure, createEditor, currentPage, type EditorOptions } from '../../web/studio/editor.ts';
import * as ops from '../../web/studio/ops.ts';

function twoPageDoc(): ProjectDoc {
  const doc = blankDoc({ title: 'Test', mode: 'card', format: 'square' });
  doc.pages[0]!.objects = [newTextObject({ id: 'a', x: 100, y: 100 }), newShapeObject({ id: 'b', x: 300, y: 300 }), newAssetObject({ asset: 'flora.daisy', id: 'c', x: 600, y: 600 })];
  doc.pages.push({ ...doc.pages[0]!, id: 'p2', name: 'Page 2', objects: [newShapeObject({ id: 'z' })] });
  return doc;
}

function make(overrides: Partial<EditorOptions> & { saves?: { rev: number; doc: ProjectDoc }[] } = {}) {
  const saves = overrides.saves ?? [];
  let rev = overrides.rev ?? 1;
  const editor = createEditor({
    id: 'prj_test',
    doc: overrides.doc ?? twoPageDoc(),
    rev,
    measure: approxMeasure,
    saveDelay: 5,
    save: async (r, doc) => {
      saves.push({ rev: r, doc });
      rev += 1;
      return { rev, updatedAt: 1000 + rev };
    },
    reload: async () => ({ doc: twoPageDoc(), rev: 50 }),
    ...overrides,
  });
  return { editor, saves };
}

const ids = (doc: ProjectDoc, page = 0) => doc.pages[page]!.objects.map((o) => o.id);

// ---- pure operations --------------------------------------------------------------------------------------

test('patchObjects changes only what it is asked to and shares the rest', () => {
  const doc = twoPageDoc();
  const next = ops.patchObjects(doc, 0, ['b'], { x: 10 });
  assert.notEqual(next, doc);
  assert.equal(next.pages[1], doc.pages[1], 'the other page is the same object');
  assert.equal(next.pages[0]!.objects[0], doc.pages[0]!.objects[0], 'untouched objects keep their identity');
  assert.equal((next.pages[0]!.objects[1] as { x: number }).x, 10);
  assert.equal(ops.patchObjects(next, 0, ['b'], { x: 10 }), next, 'setting the same value is not a change');
  assert.equal(ops.patchObjects(doc, 0, ['nope'], { x: 1 }), doc);
});

test('object limits are respected', () => {
  let doc = blankDoc();
  const many = Array.from({ length: LIMITS.MAX_OBJECTS_PER_PAGE }, () => newShapeObject());
  doc = ops.addObjects(doc, 0, many);
  assert.equal(doc.pages[0]!.objects.length, LIMITS.MAX_OBJECTS_PER_PAGE);
  assert.equal(ops.addObjects(doc, 0, [newShapeObject()]), doc, 'one more is refused');
  assert.equal(ops.canAddObject(doc, 0), false);
  const dup = ops.duplicateObjects(doc, 0, [doc.pages[0]!.objects[0]!.id]);
  assert.equal(dup.ids.length, 0);
});

test('removing, reordering and duplicating', () => {
  const doc = twoPageDoc();
  assert.deepEqual(ids(ops.removeObjects(doc, 0, ['a', 'c'])), ['b']);
  assert.deepEqual(ids(ops.reorderObjects(doc, 0, ['a'], 'front')), ['b', 'c', 'a']);
  assert.deepEqual(ids(ops.reorderObjects(doc, 0, ['c'], 'back')), ['c', 'a', 'b']);
  assert.equal(ops.reorderObjects(doc, 0, ['c'], 'front'), doc, 'already on top');
  const dup = ops.duplicateObjects(doc, 0, ['b']);
  assert.equal(dup.doc.pages[0]!.objects.length, 4);
  assert.notEqual(dup.ids[0], 'b');
  const copy = dup.doc.pages[0]!.objects.find((o) => o.id === dup.ids[0])!;
  assert.equal(copy.x, 336, 'nudged so it does not hide the original');
});

test('locked objects do not move', () => {
  let doc = twoPageDoc();
  doc = ops.patchObjects(doc, 0, ['a'], { locked: true });
  const moved = ops.moveObjects(doc, 0, ['a', 'b'], 20, 5);
  assert.equal(moved.pages[0]!.objects[0]!.x, 100);
  assert.equal(moved.pages[0]!.objects[1]!.x, 320);
  assert.equal(ops.moveObjects(doc, 0, ['a', 'b'], 0, 0), doc);
});

test('aligning to the page', () => {
  const doc = twoPageDoc();
  const centred = ops.alignObjects(doc, 0, ['b'], 'center', true);
  const b = centred.pages[0]!.objects[1]!;
  assert.equal(b.x + b.w / 2, doc.width / 2);
  const right = ops.alignObjects(doc, 0, ['b'], 'right', true);
  assert.equal(right.pages[0]!.objects[1]!.x + 300, doc.width);
});

test('new objects are placed in the middle and step aside from each other', () => {
  const doc = blankDoc({ format: 'square' });
  const first = ops.placeInMiddle(doc, 0, newShapeObject({ w: 200, h: 200 }));
  assert.equal(first.x, 440);
  const withFirst = ops.addObjects(doc, 0, [first]);
  const second = ops.placeInMiddle(withFirst, 0, newShapeObject({ w: 200, h: 200 }));
  assert.equal(second.x, 476, 'steps right and down so it does not hide the first');
});

test('text boxes grow to fit their words but never shrink', () => {
  const short = newTextObject({ text: 'Hi', w: 400, h: 400 });
  assert.equal(ops.growToFit(short, approxMeasure), short, 'a tall box is left alone');
  const long = newTextObject({ text: 'word '.repeat(80), w: 300, h: 60, size: 40 });
  const grown = ops.growToFit(long, approxMeasure);
  assert.ok(grown.h > 200, `grew to ${grown.h}`);
  assert.ok(grown.h >= ops.textHeight(long, approxMeasure));
});

test('pages: add copies the look, the last page cannot be removed, order can change', () => {
  const doc = twoPageDoc();
  const a = ops.addPageAfter(doc, 0);
  assert.equal(a.doc.pages.length, 3);
  assert.equal(a.index, 1);
  assert.deepEqual(a.doc.pages[1]!.objects, []);
  assert.deepEqual(a.doc.pages[1]!.bg, doc.pages[0]!.bg);
  const d = ops.duplicatePageAt(doc, 0);
  assert.equal(d.doc.pages.length, 3);
  assert.notEqual(d.doc.pages[1]!.id, doc.pages[0]!.id);
  assert.notEqual(d.doc.pages[1]!.objects[0]!.id, 'a', 'copied objects get new ids');
  const single = blankDoc();
  assert.equal(ops.removePageAt(single, 0).doc, single);
  const moved = ops.movePage(doc, 0, 1);
  assert.deepEqual(moved.pages.map((p) => p.id), ['p2', doc.pages[0]!.id]);
  const maxed = { ...doc, pages: Array.from({ length: LIMITS.MAX_PAGES }, (_, i) => ({ ...doc.pages[0]!, id: `p${i}` })) };
  assert.equal(ops.addPageAfter(maxed, 0).doc, maxed);
});

test('changing the page size scales everything together and centres it', () => {
  const doc = twoPageDoc();
  const wide = ops.resizePage(doc, 'landscape');
  assert.equal(wide.width, 1920);
  assert.equal(wide.height, 1080);
  assert.equal(wide.format, 'landscape');
  // a square page becomes a landscape one with the same scale (1) and the content moved to the middle
  const a = wide.pages[0]!.objects[0]!;
  assert.equal(a.x, 100 + 420);
  assert.equal(a.w, 400);
  const tall = ops.resizePage(doc, 'story');
  const t = tall.pages[0]!.objects[0]!;
  assert.equal(t.w, 400, 'width is the limit when going to a taller page, scale stays 1');
  assert.equal(t.y, 100 + 420);
  const small = ops.resizePage(doc, 'custom', { w: 540, h: 540 });
  assert.equal(small.width, 540);
  const text = small.pages[0]!.objects[0]!;
  assert.equal(text.type === 'text' ? text.size : 0, 28, 'text scales with the page');
  assert.equal(ops.resizePage(doc, 'square'), doc);
});

test('applyLookToAll copies the background, border and corners', () => {
  let doc = twoPageDoc();
  doc = ops.setPageProps(doc, 0, { bg: { kind: 'solid', color: '#112233' }, cornerRadius: 24 });
  const all = ops.applyLookToAll(doc, 0);
  assert.deepEqual(all.pages[1]!.bg, { kind: 'solid', color: '#112233' });
  assert.equal(all.pages[1]!.cornerRadius, 24);
  assert.equal(all.pages[1]!.objects, doc.pages[1]!.objects, 'content is untouched');
});

// ---- the editor ---------------------------------------------------------------------------------------------

test('every change can be undone and redone, and a new change clears redo', () => {
  const { editor } = make();
  editor.select(['b']);
  editor.patchSelected({ x: 1 });
  editor.patchSelected({ y: 2 });
  assert.equal(editor.state().past.length, 2);
  editor.undo();
  assert.equal((currentPage(editor.state()).objects[1] as { y: number }).y, 300);
  assert.equal(editor.state().future.length, 1);
  editor.redo();
  assert.equal((currentPage(editor.state()).objects[1] as { y: number }).y, 2);
  editor.undo();
  editor.patchSelected({ x: 77 });
  assert.equal(editor.state().future.length, 0);
  editor.undo();
  editor.undo();
  editor.undo();
  assert.equal(editor.state().past.length, 0, 'nothing more to undo');
  assert.equal((currentPage(editor.state()).objects[1] as { x: number }).x, 300);
  editor.dispose();
});

test('typing, sliders and nudges with the same key are one undo step; other changes are not', () => {
  let clock = 1000;
  const { editor } = make({ now: () => clock });
  editor.select(['a']);
  for (const ch of ['H', 'He', 'Hel', 'Hell', 'Hello']) {
    editor.patchSelected({ text: ch }, 'text:a');
    clock += 100;
  }
  assert.equal(editor.state().past.length, 1, 'five keystrokes, one step');
  clock += 5000;
  editor.patchSelected({ text: 'Hello again' }, 'text:a');
  assert.equal(editor.state().past.length, 2, 'a pause starts a new step');
  editor.patchSelected({ size: 80 }, 'size:a');
  editor.patchSelected({ text: 'Hello again!' }, 'text:a');
  assert.equal(editor.state().past.length, 4, 'different keys never merge');
  editor.undo();
  assert.equal((currentPage(editor.state()).objects[0] as { text: string }).text, 'Hello again');
  editor.dispose();
});

test('a drag is one undo step and can be cancelled', () => {
  const { editor } = make();
  editor.select(['b']);
  editor.gesture.begin();
  for (let i = 1; i <= 10; i++) editor.gesture.preview((d) => ops.moveObjects(d, 0, ['b'], i * 5, 0));
  assert.equal(editor.state().past.length, 0, 'nothing in the history while dragging');
  assert.equal(editor.state().doc.pages[0]!.objects[1]!.x, 350);
  editor.gesture.end();
  assert.equal(editor.state().past.length, 1);
  assert.equal(editor.state().doc.pages[0]!.objects[1]!.x, 350);
  editor.undo();
  assert.equal(editor.state().doc.pages[0]!.objects[1]!.x, 300);

  editor.gesture.begin();
  editor.gesture.preview((d) => ops.moveObjects(d, 0, ['b'], 99, 0));
  editor.gesture.cancel();
  assert.equal(editor.state().doc.pages[0]!.objects[1]!.x, 300);
  editor.gesture.begin();
  editor.gesture.end();
  assert.equal(editor.state().past.length, 0, 'a click that moved nothing leaves no step');
  editor.dispose();
});

test('selection follows what exists, and adding selects the new object', () => {
  const { editor } = make();
  editor.select(['a', 'b']);
  editor.removeSelected();
  assert.deepEqual(editor.state().selection, []);
  assert.deepEqual(ids(editor.state().doc), ['c']);
  editor.undo();
  assert.deepEqual(ids(editor.state().doc), ['a', 'b', 'c']);
  const [made] = editor.add([newImageObject({ w: 300, h: 200 })]);
  assert.deepEqual(editor.state().selection, [made]);
  editor.toggle('a');
  assert.deepEqual(editor.state().selection, [made, 'a']);
  editor.toggle(made as string);
  assert.deepEqual(editor.state().selection, ['a']);
  editor.selectAll();
  assert.equal(editor.state().selection.length, 4);
  editor.gotoPage(1);
  assert.deepEqual(editor.state().selection, [], 'moving to another page clears the selection');
  editor.dispose();
});

test('locked objects are not deleted by the keyboard', () => {
  const { editor } = make();
  editor.patch(['a'], { locked: true });
  editor.select(['a', 'b']);
  editor.removeSelected();
  assert.deepEqual(ids(editor.state().doc), ['a', 'c']);
  editor.dispose();
});

test('copy, cut and paste', () => {
  const { editor } = make();
  editor.select(['b']);
  editor.copy();
  editor.paste();
  assert.equal(editor.state().doc.pages[0]!.objects.length, 4);
  const first = editor.state().selection[0] as string;
  editor.paste();
  assert.equal(editor.state().doc.pages[0]!.objects.length, 5);
  assert.notEqual(editor.state().selection[0], first);
  editor.gotoPage(1);
  editor.paste();
  assert.equal(editor.state().doc.pages[1]!.objects.length, 2, 'pastes into the page that is open');
  editor.select([editor.state().doc.pages[1]!.objects[0]!.id]);
  editor.cut();
  assert.equal(editor.state().doc.pages[1]!.objects.length, 1);
  editor.dispose();
});

test('text typed into a box makes the box taller when it needs to', () => {
  const { editor } = make();
  editor.patch(['a'], { w: 300, h: 60, size: 40, text: 'word '.repeat(60) }, 'text:a');
  const a = editor.state().doc.pages[0]!.objects[0] as { h: number };
  assert.ok(a.h > 200, `box grew to ${a.h}`);
  editor.dispose();
});

test('pages: adding opens the new page; removing keeps the position sensible', () => {
  const { editor } = make();
  editor.addPage();
  assert.equal(editor.state().doc.pages.length, 3);
  assert.equal(editor.state().page, 1);
  editor.removePage();
  assert.equal(editor.state().doc.pages.length, 2);
  editor.movePage(0, 1);
  assert.equal(editor.state().doc.pages[0]!.id, 'p2');
  assert.equal(editor.state().page, 1);
  editor.undo();
  assert.equal(editor.state().doc.pages[1]!.id, 'p2');
  editor.dispose();
});

// ---- saving -----------------------------------------------------------------------------------------------------

test('changes are saved after a short pause, with the revision the server gave', async () => {
  const { editor, saves } = make({ rev: 4 });
  assert.equal(editor.state().save, 'saved');
  editor.patch(['a'], { x: 5 });
  assert.equal(editor.state().save, 'unsaved');
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(saves.length, 1);
  assert.equal(saves[0]!.rev, 4);
  assert.equal(editor.state().save, 'saved');
  assert.equal(editor.state().rev, 5);
  assert.equal(editor.state().lastSavedAt, 1005);
  editor.patch(['a'], { x: 6 });
  assert.equal(await editor.flush(), true);
  assert.equal(saves[1]!.rev, 5, 'the next save uses the new revision');
  assert.equal(await editor.flush(), true);
  assert.equal(saves.length, 2, 'nothing changed, so nothing is sent');
  editor.dispose();
});

test('a change made while saving is saved right after', async () => {
  const saves: number[] = [];
  let release: (() => void) | null = null;
  let rev = 1;
  const { editor } = make({
    save: async (r) => {
      saves.push(r);
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      rev += 1;
      return { rev, updatedAt: rev };
    },
  });
  editor.patch(['a'], { x: 1 });
  const first = editor.flush();
  editor.patch(['a'], { x: 2 });
  assert.equal(editor.state().save, 'unsaved');
  (release as unknown as () => void)();
  await first;
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(saves.length, 2, 'the second change was sent after the first finished');
  (release as unknown as (() => void) | null)?.();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(editor.state().save, 'saved');
  assert.equal(editor.state().doc.pages[0]!.objects[0]!.x, 2);
  editor.dispose();
});

test('a conflict stops saving until it is resolved, and either choice works', async () => {
  let fail = true;
  const saves: number[] = [];
  const base = {
    save: async (r: number) => {
      saves.push(r);
      if (fail) throw new SaveFailure('conflict', 'Changed elsewhere.', 9);
      return { rev: r + 1, updatedAt: 1 };
    },
  };
  const { editor } = make(base);
  editor.patch(['a'], { x: 1 });
  assert.equal(await editor.flush(), false);
  assert.equal(editor.state().save, 'conflict');
  assert.equal(editor.state().currentRev, 9);
  editor.patch(['a'], { x: 2 });
  assert.equal(editor.state().save, 'conflict', 'further edits do not hide the conflict');
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(saves.length, 1, 'no more attempts while in conflict');
  fail = false;
  await editor.resolveConflict('keep');
  assert.equal(saves[saves.length - 1], 9, 'saved on top of the server revision');
  assert.equal(editor.state().save, 'saved');
  assert.equal(editor.state().doc.pages[0]!.objects[0]!.x, 2, 'my changes were kept');
  editor.dispose();

  const second = make({ save: async () => { throw new SaveFailure('conflict', 'Changed elsewhere.', 12); } });
  second.editor.patch(['a'], { x: 1 });
  await second.editor.flush();
  await second.editor.resolveConflict('reload');
  const s = second.editor.state();
  assert.equal(s.rev, 50);
  assert.equal(s.save, 'saved');
  assert.equal(s.past.length, 0, 'history starts again from the newer copy');
  assert.equal(s.doc.pages[0]!.objects[0]!.x, 100);
  second.editor.dispose();
});

test('offline and other failures are reported and can be retried', async () => {
  let mode: 'offline' | 'bad' | 'ok' = 'offline';
  const { editor } = make({
    save: async (r) => {
      if (mode === 'offline') throw new SaveFailure('offline', 'No connection.');
      if (mode === 'bad') throw new SaveFailure('other', 'This wish is too large to save.');
      return { rev: r + 1, updatedAt: 1 };
    },
  });
  editor.patch(['a'], { x: 1 });
  assert.equal(await editor.flush(), false);
  assert.equal(editor.state().save, 'offline');
  mode = 'bad';
  editor.retrySave();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(editor.state().save, 'error');
  assert.equal(editor.state().saveMessage, 'This wish is too large to save.');
  mode = 'ok';
  editor.retrySave();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(editor.state().save, 'saved');
  editor.dispose();
});
