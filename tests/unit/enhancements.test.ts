// Unit tests for Track 2 & Track 3 upgrades: PDF booklet builder, object spacing distribution,
// photo SVG filters, includeFx toggle, and ambient soundscape definitions.

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import sharp from 'sharp';
import { synthesizeSoundscapeWav } from '../../server/render/audio.ts';
import { ffmpegArgs } from '../../server/render/worker.ts';
import { parseDoc } from '../../server/schema.ts';
import { FX_PRESETS, newAnim, poseAt, PRESETS } from '../../shared/anim.ts';
import { SOUNDSCAPES } from '../../shared/audio.ts';
import { AUTO_THEMES, buildAutoWish, MESSAGE_STARTERS, personalizeTemplate, QUICK_FX_OPTIONS } from '../../shared/automake.ts';
import { OCCASIONS } from '../../shared/occasions.ts';
import { renderPageSvg, REST } from '../../shared/render.ts';
import { blankDoc, newImageObject, newShapeObject, newTextObject } from '../../shared/scene.ts';
import { approxMeasure } from '../../shared/textlayout.ts';
import { buildJpegPdf } from '../../web/lib/pdf.ts';
import { distributeObjects } from '../../web/studio/ops.ts';

describe('print-ready PDF booklet generator', () => {
  test('produces a valid multi-page PDF 1.4 document with exact xref offsets', () => {
    const fakeJpeg1 = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);
    const fakeJpeg2 = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);
    const pdf = buildJpegPdf([
      { jpeg: fakeJpeg1, widthPx: 1080, heightPx: 1080 },
      { jpeg: fakeJpeg2, widthPx: 1080, heightPx: 1440 },
    ]);
    const text = new TextDecoder('latin1').decode(pdf);
    assert.ok(text.startsWith('%PDF-1.4\n'), 'starts with PDF 1.4 header');
    assert.ok(text.includes('/Count 2'), 'declares 2 pages');
    assert.ok(text.includes('/Width 1080 /Height 1080'), 'embeds first page dimensions');
    assert.ok(text.includes('/Width 1080 /Height 1440'), 'embeds second page dimensions');
    assert.ok(text.includes('/Filter /DCTDecode'), 'uses JPEG DCTDecode streams');
    assert.ok(text.trimEnd().endsWith('%%EOF'), 'ends with %%EOF');

    // Verify startxref points directly to "xref\n"
    const m = /startxref\n(\d+)\n%%EOF/.exec(text);
    assert.ok(m, 'has startxref offset');
    const xrefPos = Number(m[1]);
    assert.equal(text.slice(xrefPos, xrefPos + 5), 'xref\n', 'startxref byte offset is exact');
  });

  test('refuses an empty page list', () => {
    assert.throws(() => buildJpegPdf([]), /At least one page/);
  });
});

describe('studio spacing distribution', () => {
  test('evenly spaces 3+ unlocked objects horizontally and vertically', () => {
    const doc = blankDoc();
    const a = newShapeObject({ id: 'o_a', x: 100, y: 100, w: 100, h: 80 });
    const b = newShapeObject({ id: 'o_b', x: 140, y: 130, w: 100, h: 80 });
    const c = newShapeObject({ id: 'o_c', x: 500, y: 500, w: 100, h: 80 });
    doc.pages[0]!.objects = [a, b, c];

    const h = distributeObjects(doc, 0, ['o_a', 'o_b', 'o_c'], 'x');
    const hx = h.pages[0]!.objects.map((o) => o.x);
    assert.deepEqual(hx, [100, 300, 500]);

    const v = distributeObjects(doc, 0, ['o_a', 'o_b', 'o_c'], 'y');
    const vy = v.pages[0]!.objects.map((o) => o.y);
    assert.deepEqual(vy, [100, 300, 500]);
  });

  test('leaves fewer than 3 objects unchanged', () => {
    const doc = blankDoc();
    const a = newShapeObject({ id: 'o_a', x: 100, y: 100, w: 100, h: 80 });
    const b = newShapeObject({ id: 'o_b', x: 400, y: 400, w: 100, h: 80 });
    doc.pages[0]!.objects = [a, b];
    assert.equal(distributeObjects(doc, 0, ['o_a', 'o_b'], 'x'), doc);
  });
});

describe('photo filters, includeFx toggle, and soundscapes', () => {
  test('renders SVG colour matrix filters for photo looks and omits them for none', () => {
    const doc = blankDoc();
    const img = newImageObject({ mediaId: 'm_demo1234', w: 800, h: 600, filter: 'vintage' });
    doc.pages[0]!.objects = [img];
    const ctx = {
      doc,
      assets: {},
      media: { m_demo1234: { url: '/api/media/m_demo1234', width: 800, height: 600 } },
      measure: approxMeasure,
      textureUrl: (id: string) => `/textures/${id}.png`,
      prefix: 't',
      mode: 'view' as const,
    };
    const filtered = renderPageSvg(ctx, 0, REST);
    assert.ok(filtered.includes('<feColorMatrix type="matrix"'), 'includes SVG colour matrix');
    assert.ok(filtered.includes('filter="url(#t-pf'), 'applies filter to photo');

    img.filter = 'none';
    const plain = renderPageSvg(ctx, 0, REST);
    assert.ok(!plain.includes('<feColorMatrix'), 'no colour matrix when filter is none');
  });

  test('includeFx: false omits page FX particles for 60fps canvas overlay mode', () => {
    const doc = blankDoc();
    doc.pages[0]!.fx = [{ id: 'fx_1', preset: 'petals', density: 3, seed: 1, start: 0, color: null }];
    const base = {
      doc,
      assets: {},
      media: {},
      measure: approxMeasure,
      textureUrl: (id: string) => `/textures/${id}.png`,
      prefix: 't',
      mode: 'view' as const,
    };
    const withFx = renderPageSvg({ ...base, includeFx: true }, 0, 2000);
    const withoutFx = renderPageSvg({ ...base, includeFx: false }, 0, 2000);
    assert.ok(withFx.includes('pointer-events="none"'), 'default SVG includes particle layer');
    assert.ok(!withoutFx.includes('pointer-events="none"'), 'includeFx: false omits particle layer');
  });

  test('soundscape catalogue includes quiet and all procedural presets', () => {
    const ids = SOUNDSCAPES.map((s) => s.id);
    for (const expected of [
      'none',
      'music-box',
      'warm-piano',
      'starlight-chimes',
      'garden-breeze',
      'birthday-box',
      'rain-piano',
      'warm-guitar',
      'lullaby-bells',
    ]) {
      assert.ok(ids.includes(expected as (typeof ids)[number]), `missing soundscape ${expected}`);
    }
    for (const s of SOUNDSCAPES) {
      assert.ok(s.label.length > 0 && s.blurb.length > 0, `soundscape ${s.id} has label and blurb`);
    }
  });
});

describe('Quick Make auto-designer', () => {
  test('provides message starters for every occasion and generates valid docs for all 6 themes', () => {
    for (const occ of OCCASIONS) {
      assert.ok((MESSAGE_STARTERS[occ.id]?.length ?? 0) >= 2, `starters missing for ${occ.id}`);
    }
    for (const theme of AUTO_THEMES) {
      const doc = buildAutoWish({
        occasion: 'birthday',
        mode: 'letter',
        theme: theme.id,
        recipient: 'Maya',
        sender: 'Arjun',
        message: 'Wishing you a year full of sunlight and joy.',
        photos: [],
      });
      const parsed = parseDoc(doc);
      assert.equal(parsed.doc.recipient, 'Maya');
      assert.equal(parsed.doc.sender, 'Arjun');
      assert.equal(parsed.doc.letter.label, 'For Maya');
      assert.ok(parsed.doc.pages[0]!.objects.some((o) => o.type === 'asset'), `${theme.id} adds floral art automatically`);
    }
  });

  test('arranges single hero photo and multi-photo spreads cleanly with optional Magic Palette', () => {
    const onePhoto = buildAutoWish({
      occasion: 'anniversary',
      mode: 'card',
      theme: 'golden-hour',
      recipient: 'Nora',
      sender: 'Sam',
      message: 'Every year with you is my favourite chapter.',
      photos: [{ mediaId: 'm_photo001', width: 1200, height: 900, caption: 'By the sea' }],
      photoFilter: 'golden',
      palette: { bgFrom: '#FFF7EE', bgTo: '#F5E4D0', accent: '#B45309', ink: '#2B1E12' },
    });
    const parsedOne = parseDoc(onePhoto).doc;
    assert.equal(parsedOne.pages.length, 2);
    const heroImg = parsedOne.pages[0]!.objects.find((o) => o.type === 'image');
    assert.ok(heroImg && heroImg.type === 'image' && heroImg.mediaId === 'm_photo001' && heroImg.filter === 'golden');

    const fourPhotos = buildAutoWish({
      occasion: 'friendship',
      mode: 'scrapbook',
      theme: 'celebration-bloom',
      recipient: 'Riya',
      sender: 'Dev',
      message: 'So grateful for every laugh we have shared.',
      photos: [
        { mediaId: 'm_p1', width: 1000, height: 1000, caption: 'Road trip' },
        { mediaId: 'm_p2', width: 1000, height: 1000, caption: 'Coffee' },
        { mediaId: 'm_p3', width: 1000, height: 1000, caption: 'Concert' },
        { mediaId: 'm_p4', width: 1000, height: 1000, caption: 'Sunset' },
      ],
    });
    const parsedFour = parseDoc(fourPhotos).doc;
    assert.ok(parsedFour.pages.length >= 4, 'cover + photo spreads + closing letter');
  });

  test('personalizeTemplate fills names, body text, empty frames, and appends extra floral photo pages', () => {
    const tpl = blankDoc({ mode: 'card' });
    tpl.title = 'Floral Card';
    tpl.pages[0]!.objects = [
      newTextObject({ role: 'title', text: 'Dear Friend,' }),
      newTextObject({ role: 'body', text: 'This is a long placeholder message written inside the built-in template for easy replacement.' }),
      newTextObject({ role: 'signature', text: 'Your name' }),
      newImageObject({ mediaId: '' }),
    ];
    const out = personalizeTemplate(tpl, {
      recipient: 'Asha',
      sender: 'Kiran',
      message: 'Happy birthday, Asha! Wishing you warmth and laughter every day.',
      photos: [
        { mediaId: 'm_slot1', width: 1200, height: 900, caption: 'First memory' },
        { mediaId: 'm_extra1', width: 1200, height: 900, caption: 'Second memory' },
        { mediaId: 'm_extra2', width: 1200, height: 900, caption: 'Third memory' },
      ],
      photoFilter: 'dreamy',
      sound: 'garden-breeze',
    });
    const parsed = parseDoc(out).doc;
    assert.equal(parsed.mode, 'scrapbook', 'upgrades single card to scrapbook when extra photo pages are added');
    assert.equal(parsed.pages.length, 2);
    assert.equal(parsed.sound, 'garden-breeze');
    const titleObj = parsed.pages[0]!.objects.find((o) => o.type === 'text' && o.role === 'title');
    assert.ok(titleObj && titleObj.type === 'text' && titleObj.text === 'Dear Asha,');
    const sigObj = parsed.pages[0]!.objects.find((o) => o.type === 'text' && o.role === 'signature');
    assert.ok(sigObj && sigObj.type === 'text' && sigObj.text === 'Kiran');
    const slotImg = parsed.pages[0]!.objects.find((o) => o.type === 'image');
    assert.ok(slotImg && slotImg.type === 'image' && slotImg.mediaId === 'm_slot1' && slotImg.filter === 'dreamy');
    const extraImgs = parsed.pages[1]!.objects.filter((o) => o.type === 'image');
    assert.equal(extraImgs.length, 2);
  });
});

describe('MP4 audio WAV synthesizer and ffmpeg muxing args', () => {
  test('synthesizes a valid 16-bit mono 44.1kHz RIFF WAVE buffer for soundscapes and returns null for none', () => {
    assert.equal(synthesizeSoundscapeWav('none', 4000), null);
    assert.equal(synthesizeSoundscapeWav(undefined, 4000), null);

    const wav = synthesizeSoundscapeWav('music-box', 2000);
    assert.ok(wav !== null);
    assert.equal(wav.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(wav.subarray(8, 12).toString('ascii'), 'WAVE');
    assert.equal(wav.readUInt16LE(20), 1, 'PCM format');
    assert.equal(wav.readUInt16LE(22), 1, 'mono');
    assert.equal(wav.readUInt32LE(24), 44_100, '44.1 kHz');
    assert.equal(wav.length, 44 + 44_100 * 2 * 2, 'exact 2-second 16-bit PCM byte length');

    // Confirm audio is audible (non-zero peak amplitude)
    let peak = 0;
    for (let i = 44; i < wav.length; i += 2) {
      const a = Math.abs(wav.readInt16LE(i));
      if (a > peak) peak = a;
    }
    assert.ok(peak > 1000, `expected audible peak, got ${peak}`);
  });

  test('synthesizes valid audible RIFF/WAVE buffers for all 4 new soundscapes', () => {
    const added = ['birthday-box', 'rain-piano', 'warm-guitar', 'lullaby-bells'] as const;
    for (const id of added) {
      const wav = synthesizeSoundscapeWav(id, 2000);
      assert.ok(wav !== null, `${id} synthesized a WAV buffer`);
      assert.equal(wav.subarray(0, 4).toString('ascii'), 'RIFF', `${id} RIFF header`);
      assert.equal(wav.subarray(8, 12).toString('ascii'), 'WAVE', `${id} WAVE header`);
      assert.equal(wav.readUInt16LE(20), 1, `${id} PCM format`);
      assert.equal(wav.readUInt16LE(22), 1, `${id} mono`);
      assert.equal(wav.readUInt32LE(24), 44_100, `${id} 44.1 kHz`);
      assert.equal(wav.readUInt16LE(34), 16, `${id} 16-bit`);
      assert.equal(wav.length, 44 + 44_100 * 2 * 2, `${id} exact 2-second PCM byte length`);

      let peak = 0;
      for (let i = 44; i < wav.length; i += 2) {
        const a = Math.abs(wav.readInt16LE(i));
        if (a > peak) peak = a;
      }
      assert.ok(peak > 1000, `${id} expected audible peak, got ${peak}`);
    }
    // Rain + piano synthesis is deterministic
    const rainA = synthesizeSoundscapeWav('rain-piano', 1000);
    const rainB = synthesizeSoundscapeWav('rain-piano', 1000);
    assert.ok(rainA !== null && rainB !== null);
    assert.deepEqual(rainA, rainB, 'rain-piano PCM synthesis is deterministic');
  });

  test('ffmpegArgs omits audio with -an by default and muxes AAC when audioFile is supplied', () => {
    const silent = ffmpegArgs({ fps: 30, crf: 21, out: 'out.mp4' });
    assert.ok(silent.includes('-an'));
    assert.ok(!silent.includes('aac'));

    const muxed = ffmpegArgs({ fps: 30, crf: 21, out: 'out.mp4', audioFile: 'track.wav' });
    assert.ok(!muxed.includes('-an'));
    assert.ok(muxed.includes('track.wav'));
    assert.ok(muxed.includes('aac'));
    assert.ok(muxed.includes('-shortest'));
  });
});

describe('cute animations and particle FX rendering', () => {
  test('all new cute FX presets render well-formed SVG and rasterize cleanly with sharp', async () => {
    const cuteFx = ['hearts', 'sakura', 'fireflies', 'bubbles', 'snowflakes', 'balloons'];
    assert.ok(FX_PRESETS.length >= 14);
    for (const preset of cuteFx) {
      const doc = blankDoc({ mode: 'card' });
      doc.pages[0]!.fx = [{ id: `fx_${preset}`, preset, density: 3, seed: 42, start: 0, color: null }];
      parseDoc(doc);
      const svg = renderPageSvg(
        {
          doc,
          assets: {},
          media: {},
          measure: approxMeasure,
          textureUrl: (id: string) => `/textures/${id}.png`,
          prefix: `cfx_${preset}`,
          mode: 'view',
        },
        0,
        2400,
      );
      assert.ok(!/NaN|Infinity|undefined/.test(svg), `${preset} produced invalid numbers`);
      const png = await sharp(Buffer.from(svg), { density: 72 }).resize({ width: 200 }).png().toBuffer();
      assert.ok(png.length > 500, `${preset} rasterized cleanly`);
    }
  });

  test('new cute entrance presets animate smoothly from hidden to exact rest', () => {
    for (const id of ['pop-in', 'letter-drop', 'unfold', 'twinkle-in', 'swirl-in']) {
      const spec = newAnim(id, 100);
      assert.equal(poseAt(spec, 0).opacity, 0, `${id} hidden before start`);
      const mid = poseAt(spec, 100 + spec.duration * 0.45);
      assert.ok(mid.opacity > 0, `${id} visible mid-flight`);
      const end = poseAt(spec, 100 + spec.duration + 10);
      assert.equal(end.opacity, 1, `${id} reaches opacity 1`);
      assert.equal(end.scale, 1, `${id} reaches scale 1`);
      assert.ok(Math.abs(end.dx) < 0.01 && Math.abs(end.dy) < 0.01 && Math.abs(end.rot) < 0.01, `${id} settles cleanly`);
    }
    assert.ok(PRESETS.length >= 28);
  });

  test('Quick Make applies chosen cute FX and animation styles across auto-wishes and templates', () => {
    assert.ok(QUICK_FX_OPTIONS.some((o) => o.id === 'hearts'));
    assert.ok(QUICK_FX_OPTIONS.some((o) => o.id === 'sakura'));
    for (const animationStyle of ['playful', 'dreamy', 'gentle'] as const) {
      const doc = buildAutoWish({
        occasion: 'birthday',
        mode: 'card',
        theme: 'blush-garden',
        recipient: 'Maya',
        sender: 'Arjun',
        message: 'Have the sweetest day!',
        photos: [],
        fxPreset: 'hearts',
        animationStyle,
      });
      const parsed = parseDoc(doc).doc;
      assert.equal(parsed.pages[0]!.fx[0]?.preset, 'hearts');
    }
    const quiet = buildAutoWish({
      occasion: 'birthday',
      mode: 'card',
      theme: 'blush-garden',
      recipient: 'Maya',
      sender: 'Arjun',
      message: 'Quiet card',
      photos: [],
      fxPreset: 'none',
    });
    assert.equal(parseDoc(quiet).doc.pages[0]!.fx.length, 0);

    const tpl = blankDoc({ mode: 'card' });
    const styledTpl = personalizeTemplate(tpl, {
      recipient: 'Maya',
      sender: 'Arjun',
      photos: [],
      fxPreset: 'sakura',
    });
    assert.equal(parseDoc(styledTpl).doc.pages[0]!.fx[0]?.preset, 'sakura');
  });
});
