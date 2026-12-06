import type { VocabEntry } from '../types';
import extendedPhrasesRaw from './cet6ExtendedPhrases.json';
import extendedWordsRaw from './cet6ExtendedWords.json';
import { CET6_PHRASES } from './cet6Phrases';
import { CET6_POLYSEMY } from './cet6Polysemy';
import { CET6_CORE_WORDS } from './cet6Words';
import { CET6_WRITING } from './cet6Writing';

const EXTENDED_WORDS = extendedWordsRaw as VocabEntry[];
const EXTENDED_PHRASES = extendedPhrasesRaw as VocabEntry[];

export const BUILTIN_CET6_ENTRIES: VocabEntry[] = [
  ...CET6_CORE_WORDS,
  ...CET6_POLYSEMY,
  ...CET6_PHRASES,
  ...CET6_WRITING,
  ...EXTENDED_WORDS,
  ...EXTENDED_PHRASES,
];

export { CET6_CORE_WORDS, CET6_PHRASES, CET6_POLYSEMY, CET6_WRITING, EXTENDED_PHRASES, EXTENDED_WORDS };
