import type { TFile } from 'obsidian';

import { NoteTitleSource } from '../plugin-settings.ts';

/**
 * The characters a file name cannot hold on some platform, or that Obsidian refuses in a note name. A
 * title that differs from the file name only by them still agrees with it.
 */
const CHARACTERS_A_FILE_NAME_CANNOT_HOLD_REG_EXP = /[\\/:*?"<>|#^[\]]/gu;

/**
 * Text that opens with an ATX level-1 heading: up to three spaces, one `#`, then a space or the end of
 * the line.
 */
const ATX_LEVEL_1_HEADING_REG_EXP = /^ {0,3}#(?:[ \t]|\r?\n|$)/u;

/**
 * Text that opens with a setext level-1 heading: a line that is not indented code, underlined with `=`.
 */
const SETEXT_LEVEL_1_HEADING_REG_EXP = /^(?! {4}|\t)[^\n]*\n {0,3}=+[ \t]*(?:\r?\n|$)/u;

/**
 * The blank lines before a note's first content.
 */
const LEADING_BLANK_LINES_REG_EXP = /^(?:[ \t]*\r?\n)*/u;

/**
 * A secondary extension at the end of a file name: `.!` in `Card.!.md`, `.excalidraw` in
 * `Drawing.excalidraw.md`. A number such as the `.5` of `Version 1.5` is not one.
 */
const SECONDARY_EXTENSION_REG_EXP = /\.(?!\d+$)[^\s.]+$/u;

/**
 * The most notes a disagreement report names before it only counts the rest.
 */
const MAX_NAMED_DISAGREEMENTS = 3;

/**
 * The three places a note's title can come from.
 */
export interface NoteTitleCandidates {
  /**
   * The note's file name without its extension.
   */
  readonly fileName: string;

  /**
   * The text of the level-1 heading that opens the note, or `null` when the note opens with anything
   * else.
   */
  readonly leadingHeading: null | string;

  /**
   * The note's `title` property, or `null` when it has none.
   */
  readonly titleProperty: null | string;
}

/**
 * How a note's title is shown.
 */
export interface NoteTitleChoice {
  /**
   * Whether a heading carrying {@link NoteTitleChoice.title} is added above the note. False when the
   * setting adds no title, and when the note's own leading heading already says it.
   */
  readonly shouldAddHeading: boolean;

  /**
   * Whether the note's own leading heading is the title, so it is marked as one.
   */
  readonly shouldMarkLeadingHeading: boolean;

  /**
   * The note's title, for the heading and for a table of contents. Under {@link NoteTitleSource.None} it
   * is still chosen, by the default order, because a book's table of contents needs one.
   */
  readonly title: string;
}

/**
 * A note whose title sources disagree.
 */
export interface NoteTitleDisagreement extends NoteTitleCandidates {
  /**
   * The note's vault path.
   */
  readonly path: string;
}

type TitleSourceKind = 'fileName' | 'leadingHeading' | 'titleProperty';

const SOURCE_ORDERS: Readonly<Record<NoteTitleSource, readonly TitleSourceKind[]>> = {
  [NoteTitleSource.FileName]: ['fileName'],
  [NoteTitleSource.HeadingFileName]: ['leadingHeading', 'fileName'],
  [NoteTitleSource.HeadingTitleFileName]: ['leadingHeading', 'titleProperty', 'fileName'],
  [NoteTitleSource.None]: ['leadingHeading', 'titleProperty', 'fileName'],
  [NoteTitleSource.TitleFileName]: ['titleProperty', 'fileName'],
  [NoteTitleSource.TitleHeadingFileName]: ['titleProperty', 'leadingHeading', 'fileName']
};

/**
 * A note whose title has been chosen, as the renderer hands it back.
 */
export interface TitledNote {
  /**
   * The note.
   */
  readonly file: Pick<TFile, 'path'>;

  /**
   * The note's title, chosen by the **Note title** setting.
   */
  readonly title: string;
}

/**
 * The title of the whole document: the title of the one note the export was started from, chosen by the
 * **Note title** setting like the heading above it. The fallback is for an export started from a folder or
 * a selection, and for a root note that was not rendered.
 *
 * @param notes - The rendered notes.
 * @param rootNote - The one note the export was started from, if any.
 * @param fallback - The title when there is no such note.
 * @returns The document's title.
 */
export function chooseDocumentTitle(notes: readonly TitledNote[], rootNote: null | Pick<TFile, 'path'>, fallback: string): string {
  return rootNote ? notes.find((note) => note.file.path === rootNote.path)?.title ?? fallback : fallback;
}

/**
 * Chooses a note's title by the configured order of sources, and says how to show it once.
 *
 * @param candidates - The note's file name, `title` property and leading heading.
 * @param source - The configured order.
 * @returns The title, and whether to add a heading for it or mark the note's own.
 */
export function chooseNoteTitle(candidates: NoteTitleCandidates, source: NoteTitleSource): NoteTitleChoice {
  let title = candidates.fileName;

  for (const kind of SOURCE_ORDERS[source]) {
    const value = candidates[kind];

    if (value !== null && value.trim() !== '') {
      title = value.trim();
      break;
    }
  }

  if (source === NoteTitleSource.None) {
    return { shouldAddHeading: false, shouldMarkLeadingHeading: false, title };
  }

  const isLeadingHeadingTheTitle = candidates.leadingHeading !== null
    && (areTitlesEqual(candidates.leadingHeading, title)
      || (title === candidates.fileName.trim() && doesFileNameMatch(candidates.fileName, candidates.leadingHeading)));

  return {
    shouldAddHeading: !isLeadingHeadingTheTitle,
    shouldMarkLeadingHeading: isLeadingHeadingTheTitle,
    title
  };
}

/**
 * Formats the disagreements for the completion notice: the first few notes with their values, then a
 * count of the rest.
 *
 * @param disagreements - The notes whose title sources disagree.
 * @returns The sentence to append to the notice, or an empty string when nothing disagrees.
 */
export function formatNoteTitleDisagreements(disagreements: readonly NoteTitleDisagreement[]): string {
  if (disagreements.length === 0) {
    return '';
  }

  const named = disagreements.slice(0, MAX_NAMED_DISAGREEMENTS).map((disagreement) => {
    const values = [`file name "${disagreement.fileName}"`];

    if (disagreement.titleProperty !== null) {
      values.push(`title "${disagreement.titleProperty}"`);
    }

    if (disagreement.leadingHeading !== null) {
      values.push(`heading "${disagreement.leadingHeading}"`);
    }

    return `${disagreement.path} (${values.join(', ')})`;
  });
  const rest = disagreements.length - named.length;
  const restClause = rest > 0 ? `, and ${String(rest)} more (see the console)` : '';
  const noun = disagreements.length === 1 ? 'note' : 'notes';
  return `Titles disagree in ${String(disagreements.length)} ${noun}: ${named.join('; ')}${restClause}.`;
}

/**
 * Whether the note body opens with a level-1 heading: an ATX `# Heading` or a setext heading underlined
 * with `=`, as its first non-blank content.
 *
 * @param body - The note's content after its frontmatter.
 * @returns Whether the first content is a level-1 heading.
 */
export function hasLeadingLevel1Heading(body: string): boolean {
  const content = body.replace(LEADING_BLANK_LINES_REG_EXP, '');
  return ATX_LEVEL_1_HEADING_REG_EXP.test(content) || SETEXT_LEVEL_1_HEADING_REG_EXP.test(content);
}

/**
 * Finds a note's title sources that disagree, ignoring case, spacing and the characters a file name
 * cannot hold. A source the note does not have takes no part. A file name agrees with a title that
 * differs from it only by a secondary extension, such as `Card.!` with `Card`.
 *
 * @param candidates - The note's file name, `title` property and leading heading.
 * @returns Whether two of the sources the note has say different things.
 */
export function hasNoteTitleDisagreement(candidates: NoteTitleCandidates): boolean {
  const otherValues = [candidates.titleProperty, candidates.leadingHeading]
    .filter((value): value is string => value !== null && value.trim() !== '')
    .map((value) => normalizeTitle(value));
  const fileNameWithoutSecondaryExtension = normalizeTitle(stripSecondaryExtension(candidates.fileName));
  const fileNameValue = otherValues.includes(fileNameWithoutSecondaryExtension)
    ? fileNameWithoutSecondaryExtension
    : normalizeTitle(candidates.fileName);
  return new Set([fileNameValue, ...otherValues]).size > 1;
}

function areTitlesEqual(left: string, right: string): boolean {
  return normalizeTitle(left) === normalizeTitle(right);
}

/**
 * Whether a title says the file name, with or without the file name's secondary extension.
 */
function doesFileNameMatch(fileName: string, title: string): boolean {
  return areTitlesEqual(fileName, title) || areTitlesEqual(stripSecondaryExtension(fileName), title);
}

function normalizeTitle(title: string): string {
  return title
    .normalize('NFC')
    .replaceAll(CHARACTERS_A_FILE_NAME_CANNOT_HOLD_REG_EXP, ' ')
    .replaceAll(/\s+/gu, ' ')
    .trim()
    .toLowerCase();
}

function stripSecondaryExtension(fileName: string): string {
  return fileName.trim().replace(SECONDARY_EXTENSION_REG_EXP, '');
}
