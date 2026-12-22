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
import {isDescription, mayChangeTickets, titleIn} from './ticket_words.js';

/** One character outside the basic plane: one code point, which JavaScript holds as two units. */
const FACE = '\u{1F600}';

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
    ['a line break before it', '\nFix the door', '\nFix the door'],
    ['a tab after it', 'Fix the door\t', 'Fix the door\t'],
    [
      'a separator of lines after it',
      'Fix the door\u2028',
      'Fix the door\u2028',
    ],
    ['spaces around a tab before it', '  \tFix the door  ', '\tFix the door'],
  ])(
    'keeps %s for the server to refuse, taking away the spaces alone',
    (_what, typed, kept) => {
      // Arrange
      const text = typed;

      // Act
      const title = titleIn(text);

      // Assert
      expect(title).toBe(kept);
    }
  );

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

  it('keeps a tab that spaces of several kinds stand around, for the server to refuse', () => {
    // Arrange
    const typed = '\u00A0 \tFix the door\u3000';

    // Act
    const title = titleIn(typed);

    // Assert
    expect(title).toBe('\tFix the door');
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
