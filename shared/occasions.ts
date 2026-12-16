// The fifteen occasions. Each carries plain-language copy for the home page, a starting greeting for
// the studio, a drawn illustration (an id from the illustration catalogue) and the kind of project
// that usually suits it.

import type { Mode, OccasionId } from './types.ts';

export interface OccasionDef {
  id: OccasionId;
  label: string;
  /** one line for the occasion card */
  blurb: string;
  /** the title a new project starts with */
  greeting: string;
  /** a first line of a message, to show how it could begin */
  opening: string;
  /** a colour from the palette that suits the mood */
  accent: string;
  /** illustration id from the catalogue */
  art: string;
  suggestedMode: Mode;
}

export const OCCASIONS: OccasionDef[] = [
  { id: 'birthday', label: 'Birthday', blurb: 'Balloons, cake and a wish for the year ahead.', greeting: 'Happy birthday', opening: 'Another year, and I am still glad you are in mine.', accent: '#F4DCE3', art: 'party.cake', suggestedMode: 'card' },
  { id: 'friendship', label: 'Friendship', blurb: 'For the person who always picks up.', greeting: 'For my friend', opening: 'I never said it properly, so here it is.', accent: '#DDE8D6', art: 'flora.daisy-stem', suggestedMode: 'scrapbook' },
  { id: 'anniversary', label: 'Anniversary', blurb: 'Another year of the two of you.', greeting: 'Happy anniversary', opening: 'Every year with you feels like the best one.', accent: '#F4DCE3', art: 'art.heart-pair', suggestedMode: 'scrapbook' },
  { id: 'love-letter', label: 'Love letter', blurb: 'Words sealed in an envelope, opened slowly.', greeting: 'My dearest', opening: 'I have been trying to find the right way to say this.', accent: '#C98799', art: 'stamp.wax-rose', suggestedMode: 'letter' },
  { id: 'family-appreciation', label: 'Family appreciation', blurb: 'Thank the people who held everything together.', greeting: 'To my family', opening: 'You never ask for thanks, so I am saying it anyway.', accent: '#EAD9C5', art: 'char.bear-hug', suggestedMode: 'letter' },
  { id: 'mothers-day', label: "Mother's Day", blurb: 'Flowers and a few honest lines for your mother.', greeting: 'Happy Mother\'s Day', opening: 'Everything good in me, I learned from you.', accent: '#F4DCE3', art: 'flora.bouquet-tulips', suggestedMode: 'letter' },
  { id: 'fathers-day', label: "Father's Day", blurb: 'A warm cup, a quiet thank-you.', greeting: 'Happy Father\'s Day', opening: 'You taught me most things without saying a word.', accent: '#EAD9C5', art: 'art.mug', suggestedMode: 'letter' },
  { id: 'graduation', label: 'Graduation', blurb: 'The cap, the scroll and the road that opens next.', greeting: 'You did it', opening: 'All the late nights were worth this day.', accent: '#E9E0F4', art: 'party.grad-cap', suggestedMode: 'card' },
  { id: 'congratulations', label: 'Congratulations', blurb: 'Good news deserves a proper cheer.', greeting: 'Congratulations', opening: 'I could not be happier for you.', accent: '#E9E0F4', art: 'party.champagne', suggestedMode: 'card' },
  { id: 'thank-you', label: 'Thank you', blurb: 'A small bouquet of gratitude.', greeting: 'Thank you', opening: 'What you did mattered more than you know.', accent: '#DDE8D6', art: 'flora.rose-posy', suggestedMode: 'card' },
  { id: 'apology', label: 'Apology', blurb: 'Honest words, sent gently.', greeting: 'I am sorry', opening: 'I was wrong, and I want to say so plainly.', accent: '#E9E0F4', art: 'flora.forget-me-not', suggestedMode: 'letter' },
  { id: 'get-well-soon', label: 'Get well soon', blurb: 'Warm tea and kind company, from a distance.', greeting: 'Get well soon', opening: 'Rest well. Everything else can wait.', accent: '#DDE8D6', art: 'art.tea-cup', suggestedMode: 'card' },
  { id: 'farewell', label: 'Farewell', blurb: 'For the last day, and the next adventure.', greeting: 'Until we meet again', opening: 'The place will not be the same without you.', accent: '#EAD9C5', art: 'wing.monarch', suggestedMode: 'scrapbook' },
  { id: 'long-distance-friendship', label: 'Long-distance friendship', blurb: 'Miles apart, still close.', greeting: 'Thinking of you', opening: 'Same moon, different sky, and you are on my mind.', accent: '#E9E0F4', art: 'art.paper-plane', suggestedMode: 'letter' },
  { id: 'just-because', label: 'Just because', blurb: 'No reason needed.', greeting: 'Just because', opening: 'Nothing special happened. I just wanted you to know.', accent: '#F4DCE3', art: 'flora.sunflower', suggestedMode: 'card' },
];

export const OCCASION_BY_ID: Record<string, OccasionDef> = Object.fromEntries(OCCASIONS.map((o) => [o.id, o]));

export function occasionLabel(id: string): string {
  return OCCASION_BY_ID[id]?.label ?? 'Something special';
}
