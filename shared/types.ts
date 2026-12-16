// The shapes shared by the server, the studio, the viewer and the tests. A project is one JSON
// document (ProjectDoc). The same document is drawn by the studio, the public viewer, the picture
// export and the video renderer, so what you edit is what the recipient sees.

export type Mode = 'card' | 'letter' | 'scrapbook';
export type FormatId = 'square' | 'portrait' | 'landscape' | 'story' | 'custom';

export type OccasionId =
  | 'birthday'
  | 'friendship'
  | 'anniversary'
  | 'love-letter'
  | 'family-appreciation'
  | 'mothers-day'
  | 'fathers-day'
  | 'graduation'
  | 'congratulations'
  | 'thank-you'
  | 'apology'
  | 'get-well-soon'
  | 'farewell'
  | 'long-distance-friendship'
  | 'just-because';

/** '#rrggbb' or '#rrggbbaa' */
export type Color = string;

export type Align = 'left' | 'center' | 'right';
export type Ease = 'linear' | 'out' | 'inOut' | 'spring';
export type Direction = 'up' | 'down' | 'left' | 'right';

/** One entrance or ambient animation on one object. Times are milliseconds from the start of the page. */
export interface AnimSpec {
  preset: string;
  start: number;
  duration: number;
  ease: Ease;
  direction: Direction;
}

/** A page-wide effect: drifting petals, butterflies, light, confetti. */
export interface FxSpec {
  id: string;
  preset: string;
  /** 1 (a few) to 5 (many) */
  density: number;
  seed: number;
  start: number;
  color: Color | null;
}

export type ImageFrame = 'none' | 'polaroid' | 'round' | 'arch' | 'soft' | 'tape';
export type ImageFilter = 'none' | 'warm' | 'vintage' | 'bw' | 'dreamy' | 'golden';
export type SoundscapeId =
  | 'none'
  | 'music-box'
  | 'warm-piano'
  | 'starlight-chimes'
  | 'garden-breeze'
  | 'birthday-box'
  | 'rain-piano'
  | 'warm-guitar'
  | 'lullaby-bells';
export type ScratchFoil = 'gold' | 'rose' | 'silver';

export interface ScratchReveal {
  enabled: boolean;
  foil: ScratchFoil;
  label: string;
}
export type ShapeKind = 'rect' | 'ellipse' | 'heart' | 'star' | 'line' | 'arch' | 'blob';
export type TextRole = 'body' | 'title' | 'signature' | 'date' | 'location' | 'caption';

export interface ObjBase {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** degrees, about the centre */
  rot: number;
  opacity: number;
  locked: boolean;
  hidden: boolean;
  name: string;
  shadow: boolean;
  anim: AnimSpec | null;
}

export interface TextObj extends ObjBase {
  type: 'text';
  text: string;
  font: string;
  size: number;
  weight: number;
  italic: boolean;
  color: Color;
  align: Align;
  /** in thousandths of the font size (like "tracking") */
  letterSpacing: number;
  lineHeight: number;
  /** background box behind the text, or null */
  fill: Color | null;
  padding: number;
  radius: number;
  role: TextRole;
}

export interface ImageObj extends ObjBase {
  type: 'image';
  /** id of an uploaded picture; empty while the slot is waiting for a photo */
  mediaId: string;
  fit: 'cover' | 'contain';
  zoom: number;
  panX: number;
  panY: number;
  frame: ImageFrame;
  filter?: ImageFilter;
  border: Color | null;
  borderWidth: number;
  radius: number;
  caption: string;
  alt: string;
}

export interface AssetObj extends ObjBase {
  type: 'asset';
  asset: string;
  flipX: boolean;
  /** overrides for the illustration's colour slots */
  colors: Record<string, Color>;
}

export interface ShapeObj extends ObjBase {
  type: 'shape';
  shape: ShapeKind;
  fill: Color | null;
  stroke: Color | null;
  strokeWidth: number;
  radius: number;
}

export type Obj = TextObj | ImageObj | AssetObj | ShapeObj;
export type ObjType = Obj['type'];

export type Background =
  | { kind: 'solid'; color: Color }
  | { kind: 'gradient'; from: Color; to: Color; angle: number }
  | { kind: 'texture'; id: string; base: Color; strength: number }
  | { kind: 'pattern'; id: string; color: Color; base: Color; scale: number }
  | { kind: 'image'; mediaId: string; fit: 'cover' | 'contain'; dim: number };

export interface Border {
  style: 'none' | 'line' | 'double' | 'dashed' | 'dotted';
  color: Color;
  width: number;
  inset: number;
}

export interface Page {
  id: string;
  name: string;
  bg: Background;
  border: Border;
  cornerRadius: number;
  objects: Obj[];
  fx: FxSpec[];
  /** shown under the page in the scrapbook viewer */
  caption: string;
  /** the last page of a scrapbook, with its closing line */
  closing: boolean;
  /** how long the page stays after its last animation, milliseconds */
  hold: number;
}

export interface LetterSettings {
  /** id of an envelope illustration */
  envelope: string;
  colors: Record<string, Color>;
  seal: 'heart' | 'wax' | 'flower' | 'none';
  sealColor: Color;
  /** the words on the front of the envelope */
  label: string;
}

export interface ProjectDoc {
  v: 1;
  title: string;
  occasion: OccasionId;
  mode: Mode;
  format: FormatId;
  width: number;
  height: number;
  templateId: string | null;
  recipient: string;
  sender: string;
  pages: Page[];
  letter: LetterSettings;
  /** how a scrapbook turns its pages */
  transition: 'page-turn' | 'fade' | 'slide';
  /** optional gentle ambient music played while viewing */
  sound?: SoundscapeId;
  /** optional metallic foil scratch-to-reveal overlay on the opening page */
  scratch?: ScratchReveal;
  /** optional recorded voice note greeting id */
  voiceId?: string | null;
}

// ---- illustrations ---------------------------------------------------------------------------------

export type AssetCategoryId =
  | 'flowers'
  | 'leaves'
  | 'borders'
  | 'butterflies'
  | 'ribbons'
  | 'bows'
  | 'envelopes'
  | 'stamps'
  | 'frames'
  | 'paper'
  | 'characters'
  | 'celebration'
  | 'light'
  | 'illustrations';

export interface AssetSlot {
  key: string;
  label: string;
  default: Color;
}

export interface EnvelopeLayers {
  /** the inside back of the envelope */
  back: string;
  /** the inside of the flap, seen when the envelope is open */
  liner: string;
  /** the front pocket */
  front: string;
  /** the outside of the flap, seen when the envelope is closed */
  flapOuter: string;
  /** where the flap folds (y) and how far the tip reaches below it */
  hingeY: number;
  flapH: number;
  /** where the seal sits when the envelope is closed */
  seal: { x: number; y: number };
}

export interface AssetMeta {
  id: string;
  name: string;
  category: AssetCategoryId;
  tags: string[];
  w: number;
  h: number;
  kind: 'art' | 'envelope';
  tier: 'free' | 'premium';
  /** the pack that unlocks it, for premium illustrations */
  collection: string | null;
  slots: AssetSlot[];
  /** a small picture that is safe to show to anyone */
  previewUrl: string;
}

export interface AssetFull extends AssetMeta {
  markup?: string;
  layers?: EnvelopeLayers;
}

/** What a published wish needs in order to draw an illustration without asking the catalogue. */
export interface EmbeddedAsset {
  id: string;
  w: number;
  h: number;
  kind: 'art' | 'envelope';
  slots: AssetSlot[];
  markup?: string;
  layers?: EnvelopeLayers;
}

export interface MediaRef {
  id: string;
  url: string;
  thumbUrl: string;
  width: number;
  height: number;
}

export interface TemplateMeta {
  id: string;
  name: string;
  blurb: string;
  mode: Mode;
  occasions: OccasionId[];
  tier: 'free' | 'premium';
  collection: string | null;
  tags: string[];
  palette: Color[];
  pages: number;
  animated: boolean;
  previewUrl: string;
  width: number;
  height: number;
}
