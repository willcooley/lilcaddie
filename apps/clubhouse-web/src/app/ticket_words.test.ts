import {
  HttpResponse,
  provideHttpClient,
  withInterceptors,
  type HttpInterceptorFn,
} from '@angular/common/http';
import {TestBed} from '@angular/core/testing';
import {provideRouter} from '@angular/router';
import {of} from 'rxjs';
import {describe, expect, it} from 'vitest';
import {ClubhouseApi} from './clubhouse_api.js';
import {
  isDescription,
  mayChangeTickets,
  NOT_A_DESCRIPTION,
  titleIn,
} from './ticket_words.js';

/** One character outside the basic plane: one code point, which JavaScript holds as two units. */
const FACE = '\u{1F600}';

/** The character a name such as U+200B stands for; half a pair where it names one. */
const characterAt = (name: string): string =>
  String.fromCodePoint(Number.parseInt(name.slice(2), 16));

describe('the title of a ticket, as the page takes it', () => {
  it('is what was typed without the spaces around it', () => {
    // Arrange
    const typed = '  Fix the till  ';

    // Act
    const title = titleIn(typed);

    // Assert
    expect(title).toBe('Fix the till');
  });

  it.each([
    ['a line break before it', '\nFix the door'],
    ['a tab after it', 'Fix the door\t'],
    ['a separator of lines after it', 'Fix the door\u2028'],
    ['spaces around a tab before it', '  \tFix the door  '],
    [
      'a tab that spaces of several kinds stand around',
      '\u00A0 \tFix the door\u3000',
    ],
    ['a zero-width space inside it', 'Fix the\u200B door'],
    ['a byte order mark before it', '\uFEFFFix the door'],
  ])('is none where the title holds %s', (_what, typed) => {
    // Arrange
    const text = typed;

    // Act
    const title = titleIn(text);

    // Assert
    expect(title).toBeNull();
  });

  it.each([
    // Control characters: U+0000 to U+001F, and U+007F to U+009F.
    ['U+0000'],
    ['U+0009'],
    ['U+000A'],
    ['U+000D'],
    ['U+001F'],
    ['U+007F'],
    ['U+0080'],
    ['U+009F'],
    // Format characters, the first and the last of each run of them.
    ['U+00AD'],
    ['U+0600'],
    ['U+0605'],
    ['U+061C'],
    ['U+06DD'],
    ['U+070F'],
    ['U+08E2'],
    ['U+180E'],
    ['U+200B'],
    ['U+200C'],
    ['U+200D'],
    ['U+200E'],
    ['U+200F'],
    ['U+202A'],
    ['U+202E'],
    ['U+2060'],
    ['U+2064'],
    ['U+2066'],
    ['U+206F'],
    ['U+FEFF'],
    ['U+FFF9'],
    ['U+FFFB'],
    ['U+110BD'],
    ['U+110CD'],
    ['U+1BCA0'],
    ['U+1BCA3'],
    ['U+1D173'],
    ['U+1D17A'],
    ['U+E0001'],
    ['U+E0020'],
    ['U+E007F'],
    // The separator of lines and the separator of paragraphs.
    ['U+2028'],
    ['U+2029'],
    // Half a pair: the first and the last of each half.
    ['U+D800'],
    ['U+DBFF'],
    ['U+DC00'],
    ['U+DFFF'],
  ])(
    'is none where the title holds %s, which the server refuses as one that does not show',
    name => {
      // Arrange
      const typed = `Fix${characterAt(name)}it`;

      // Act
      const title = titleIn(typed);

      // Assert
      expect(title).toBeNull();
    }
  );

  it.each([
    // The neighbours of the control characters.
    ['U+0020'],
    ['U+007E'],
    ['U+00A0'],
    // The neighbours of each run of format characters, and of the two separators.
    ['U+00AC'],
    ['U+00AE'],
    ['U+0606'],
    ['U+061B'],
    ['U+061E'],
    ['U+06DC'],
    ['U+06DE'],
    ['U+0710'],
    ['U+08E3'],
    ['U+180D'],
    ['U+200A'],
    ['U+2010'],
    ['U+2027'],
    ['U+202F'],
    ['U+205F'],
    ['U+FF01'],
    ['U+FFFC'],
    ['U+110BC'],
    ['U+110BE'],
    ['U+1BC9F'],
    ['U+1D172'],
    ['U+1D17B'],
    ['U+E0100'],
    // The neighbours of the halves of pairs, and a whole pair.
    ['U+D7FB'],
    ['U+E000'],
    ['U+1F600'],
    // What stands for a character that could not be read, a selector of a variant, and an ideographic space.
    ['U+FFFD'],
    ['U+FDD0'],
    ['U+FFFE'],
    ['U+FFFF'],
    ['U+10FFFF'],
    ['U+FE0F'],
    ['U+3000'],
  ])('keeps %s inside a title, which the server takes', name => {
    // Arrange
    const typed = `Fix${characterAt(name)}it`;

    // Act
    const title = titleIn(typed);

    // Assert
    expect(title).toBe(typed);
  });

  it.each([
    ['a no-break space before it', '\u00A0Fix the door'],
    ['an ideographic space after it', 'Fix the door\u3000'],
    ['a narrow no-break space after it', 'Fix the door\u202F'],
    [
      'an en quad before it and a hair space after it',
      '\u2000Fix the door\u200A',
    ],
    [
      'spaces of several kinds around it',
      ' \u00A0\u3000Fix the door\u2009 \u00A0',
    ],
  ])('is what was typed without %s', (_what, typed) => {
    // Arrange
    const text = typed;

    // Act
    const title = titleIn(text);

    // Assert
    expect(title).toBe('Fix the door');
  });

  it.each([
    ['a no-break space', 'Fix\u00A0the door'],
    ['an ideographic space', 'Fix the\u3000door'],
  ])('keeps %s inside it', (_what, typed) => {
    // Arrange
    const text = typed;

    // Act
    const title = titleIn(text);

    // Assert
    expect(title).toBe(typed);
  });

  it('is none where no-break and ideographic spaces alone were typed', () => {
    // Arrange
    const typed = '\u00A0\u3000\u00A0';

    // Act
    const title = titleIn(typed);

    // Assert
    expect(title).toBeNull();
  });

  it('is the 200 characters typed where spaces stand around them, which are not counted', () => {
    // Arrange
    const longest = 'a'.repeat(200);
    const typed = `  ${longest} `;

    // Act
    const title = titleIn(typed);

    // Assert
    expect(title).toBe(longest);
  });

  it.each([
    ['nothing', ''],
    ['spaces alone', '   '],
  ])('is none where %s was typed', (_what, typed) => {
    // Arrange
    const text = typed;

    // Act
    const title = titleIn(text);

    // Assert
    expect(title).toBeNull();
  });

  it.each([
    ['letters', 'a'],
    ['characters outside the basic plane', FACE],
  ])(
    'may have 200 characters, counted as the server counts them, of %s',
    (_kind, character) => {
      // Arrange
      const typed = character.repeat(200);

      // Act
      const title = titleIn(typed);

      // Assert
      expect(title).toBe(typed);
    }
  );

  it.each([
    ['letters', 'a'],
    ['characters outside the basic plane', FACE],
  ])('is none where 201 characters of %s were typed', (_kind, character) => {
    // Arrange
    const typed = character.repeat(201);

    // Act
    const title = titleIn(typed);

    // Assert
    expect(title).toBeNull();
  });
});

describe('the description of a ticket, as the page takes it', () => {
  it('may be empty', () => {
    // Arrange
    const typed = '';

    // Act
    const taken = isDescription(typed);

    // Assert
    expect(taken).toBe(true);
  });

  it.each([
    ['letters', 'a'],
    ['characters outside the basic plane', FACE],
  ])(
    'may have 10,000 characters, counted as the server counts them, of %s',
    (_kind, character) => {
      // Arrange
      const typed = character.repeat(10_000);

      // Act
      const taken = isDescription(typed);

      // Assert
      expect(taken).toBe(true);
    }
  );

  it.each([
    ['letters', 'a'],
    ['characters outside the basic plane', FACE],
  ])('may not have 10,001 characters of %s', (_kind, character) => {
    // Arrange
    const typed = character.repeat(10_001);

    // Act
    const taken = isDescription(typed);

    // Assert
    expect(taken).toBe(false);
  });

  it('says of a description it refuses that it has at most 10,000 characters, and none that does not show but a line break or a tab', () => {
    // Arrange
    const said = NOT_A_DESCRIPTION;

    // Act
    const length = said.length;

    // Assert
    expect(said).toBe(
      'A description has at most 10,000 characters, and none that does not show but a line break or a tab.'
    );
    expect(length).toBe(99);
  });

  it.each([
    ['U+0000'],
    ['U+0001'],
    ['U+0008'],
    ['U+000B'],
    ['U+000C'],
    ['U+000E'],
    ['U+001B'],
    ['U+001F'],
    ['U+007F'],
    ['U+0080'],
    ['U+0085'],
    ['U+009F'],
  ])(
    'may not hold %s, a control character that lays nothing out, which the server refuses',
    name => {
      // Arrange
      const typed = `It adds${characterAt(name)}wrongly.`;

      // Act
      const taken = isDescription(typed);

      // Assert
      expect(taken).toBe(false);
    }
  );

  it.each([
    ['between two letters', 'a\rb'],
    ['as its last character', 'It adds wrongly.\r'],
    ['as its only character', '\r'],
    ['before another that stands before a line feed', 'a\r\r\nb'],
    ['after a line feed, at the end', 'a\n\r'],
    ['before a tab', 'a\r\tb'],
    ['after a whole line break', 'a\r\n\rb'],
  ])(
    'may not hold a carriage return before no line feed: %s',
    (_where, typed) => {
      // Arrange
      const returns = typed.split('\r').length - 1;

      // Act
      const taken = isDescription(typed);

      // Assert
      expect(returns).toBeGreaterThan(0);
      expect(taken).toBe(false);
    }
  );

  it.each([
    ['the first half alone, U+D83D', [0xd83d]],
    ['the second half alone, U+DE00', [0xde00]],
    ['the lowest first half, U+D800', [0xd800]],
    ['the highest first half, U+DBFF', [0xdbff]],
    ['the lowest second half, U+DC00', [0xdc00]],
    ['the highest second half, U+DFFF', [0xdfff]],
    ['the two halves the wrong way round', [0xde00, 0xd83d]],
    ['two first halves', [0xd83d, 0xd83d]],
    ['a first half before a letter', [0xd83d, 0x61]],
    ['a whole pair and then a second half', [0xd83d, 0xde00, 0xde00]],
  ])('may not hold half a surrogate pair: %s', (_which, units) => {
    // Arrange
    const typed = `It adds ${String.fromCharCode(...units)}`;

    // Act
    const taken = isDescription(typed);

    // Assert
    expect(taken).toBe(false);
  });

  it.each([
    ['a line feed', 'It adds wrongly.\nSee the receipt.'],
    ['a line feed as its last character', 'It adds wrongly.\n'],
    ['line feeds alone', '\n\n'],
    [
      'a carriage return and a line feed',
      'It adds wrongly.\r\nSee the receipt.',
    ],
    ['a carriage return and a line feed as its end', 'It adds wrongly.\r\n'],
    ['two line breaks written with carriage returns', 'a\r\n\r\nb'],
    ['a tab', 'Monday\t3.50'],
    ['a tab alone', '\t'],
    ['a whole pair', `It adds ${FACE} wrongly.`],
    ['two whole pairs side by side', `${FACE}${FACE}`],
  ])('may hold %s', (_what, typed) => {
    // Arrange
    const units = typed.length;

    // Act
    const taken = isDescription(typed);

    // Assert
    expect(units).toBeGreaterThan(0);
    expect(taken).toBe(true);
  });

  it.each([
    ['U+0009'],
    ['U+000A'],
    ['U+0020'],
    ['U+007E'],
    ['U+00A0'],
    ['U+00AD'],
    ['U+0600'],
    ['U+200B'],
    ['U+200D'],
    ['U+202E'],
    ['U+2028'],
    ['U+2029'],
    ['U+2060'],
    ['U+FEFF'],
    ['U+FFF9'],
    ['U+E0001'],
    ['U+D7FF'],
    ['U+E000'],
    ['U+FFFD'],
    ['U+FFFF'],
    ['U+10FFFF'],
  ])(
    'may hold %s, which the server takes in a description: it refuses no format character and no separator there',
    name => {
      // Arrange
      const typed = `It adds${characterAt(name)}wrongly.`;

      // Act
      const taken = isDescription(typed);

      // Assert
      expect(taken).toBe(true);
    }
  );

  it('may have 10,000 characters where 5,000 of them are carriage returns before line feeds, and not one more', () => {
    // Arrange
    const most = '\r\n'.repeat(5_000);

    // Act
    const taken = [isDescription(most), isDescription(`${most}a`)];

    // Assert
    expect(most).toHaveLength(10_000);
    expect(taken).toEqual([true, false]);
  });

  it('may not have 10,000 characters where one of them is a control character', () => {
    // Arrange
    const typed = `${'a'.repeat(9_999)}${characterAt('U+0001')}`;

    // Act
    const taken = isDescription(typed);

    // Assert
    expect(typed).toHaveLength(10_000);
    expect(taken).toBe(false);
  });
});

describe('whether the caller may change tickets', () => {
  /** The page's client once the server has said `session` of who is signed in. */
  async function apiTold(session: object): Promise<ClubhouseApi> {
    const sayingWhoIsSignedIn: HttpInterceptorFn = (request, next) =>
      request.method === 'GET' && request.url === '/api/session'
        ? of(new HttpResponse({status: 200, body: session}))
        : next(request);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([sayingWhoIsSignedIn])),
        provideRouter([]),
      ],
    });
    const api = TestBed.inject(ClubhouseApi);
    await api.session();
    return api;
  }

  it.each([
    ['an administrator', 'administrator', true],
    ['a person with an account, whom a project may name', 'member', true],
    ['the reader', 'reader', false],
  ])(
    'says of %s what the server shows projects to',
    async (_who, role, may) => {
      // Arrange
      const api = await apiTold({
        way: 'company',
        caller: {role, name: 'Ada Lovelace', account: false},
      });

      // Act
      const allowed = mayChangeTickets(api);

      // Assert
      expect(allowed).toBe(may);
    }
  );

  it('says no where nobody is signed in', async () => {
    // Arrange
    const api = await apiTold({way: 'keys', caller: null});

    // Act
    const allowed = mayChangeTickets(api);

    // Assert
    expect(allowed).toBe(false);
  });
});
