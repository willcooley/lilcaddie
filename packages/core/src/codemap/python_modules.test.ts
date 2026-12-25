import {describe, expect, it} from 'vitest';

import {isInterpreterModule, isStandardModule} from './python_modules.js';

/** What `sorted(sys.stdlib_module_names)` gives in CPython 3.13, on Linux and Windows alike. */
const STANDARD: readonly string[] = `
__future__ _abc _aix_support _android_support _apple_support _ast
_asyncio _bisect _blake2 _bz2 _codecs _codecs_cn _codecs_hk
_codecs_iso2022 _codecs_jp _codecs_kr _codecs_tw _collections
_collections_abc _colorize _compat_pickle _compression _contextvars _csv
_ctypes _curses _curses_panel _datetime _dbm _decimal _elementtree
_frozen_importlib _frozen_importlib_external _functools _gdbm _hashlib
_heapq _imp _interpchannels _interpqueues _interpreters _io _ios_support
_json _locale _lsprof _lzma _markupbase _md5 _multibytecodec
_multiprocessing _opcode _opcode_metadata _operator _osx_support
_overlapped _pickle _posixshmem _posixsubprocess _py_abc _pydatetime
_pydecimal _pyio _pylong _pyrepl _queue _random _scproxy _sha1 _sha2
_sha3 _signal _sitebuiltins _socket _sqlite3 _sre _ssl _stat _statistics
_string _strptime _struct _suggestions _symtable _sysconfig _thread
_threading_local _tkinter _tokenize _tracemalloc _typing _uuid _warnings
_weakref _weakrefset _winapi _wmi _zoneinfo abc antigravity argparse
array ast asyncio atexit base64 bdb binascii bisect builtins bz2 cProfile
calendar cmath cmd code codecs codeop collections colorsys compileall
concurrent configparser contextlib contextvars copy copyreg csv ctypes
curses dataclasses datetime dbm decimal difflib dis doctest email
encodings ensurepip enum errno faulthandler fcntl filecmp fileinput
fnmatch fractions ftplib functools gc genericpath getopt getpass gettext
glob graphlib grp gzip hashlib heapq hmac html http idlelib imaplib
importlib inspect io ipaddress itertools json keyword linecache locale
logging lzma mailbox marshal math mimetypes mmap modulefinder msvcrt
multiprocessing netrc nt ntpath nturl2path numbers opcode operator
optparse os pathlib pdb pickle pickletools pkgutil platform plistlib
poplib posix posixpath pprint profile pstats pty pwd py_compile pyclbr
pydoc pydoc_data pyexpat queue quopri random re readline reprlib resource
rlcompleter runpy sched secrets select selectors shelve shlex shutil
signal site smtplib socket socketserver sqlite3 sre_compile sre_constants
sre_parse ssl stat statistics string stringprep struct subprocess
symtable sys sysconfig syslog tabnanny tarfile tempfile termios textwrap
this threading time timeit tkinter token tokenize tomllib trace traceback
tracemalloc tty turtle turtledemo types typing unicodedata unittest
urllib uuid venv warnings wave weakref webbrowser winreg winsound wsgiref
xml xmlrpc zipapp zipfile zipimport zlib zoneinfo
`
  .trim()
  .split(/\s+/);

describe('a module that comes with Python', () => {
  it('is known by its name, for each of the 290 of Python 3.13', () => {
    // Arrange
    const names = STANDARD;

    // Act
    const unknown = names.filter(name => !isStandardModule(name));

    // Assert
    expect(names).toHaveLength(290);
    expect(unknown).toEqual([]);
  });

  it.each(['requests', 'orders', 'imp', 'distutils', 'annotationlib', ''])(
    'is not taken for one where Python 3.13 has none of that name: "%s"',
    name => {
      // Arrange
      const module = name;

      // Act
      const known = isStandardModule(module);

      // Assert
      expect(known).toBe(false);
    }
  );

  it('is never looked for in a folder where it is built into the interpreter of every platform, or frozen into it', () => {
    // Arrange
    const names = STANDARD;

    // Act
    const inInterpreter = names.filter(name => isInterpreterModule(name));

    // Assert
    expect(inInterpreter).toEqual([
      '_abc',
      '_ast',
      '_codecs',
      '_collections',
      '_collections_abc',
      '_frozen_importlib',
      '_frozen_importlib_external',
      '_functools',
      '_imp',
      '_io',
      '_locale',
      '_operator',
      '_signal',
      '_sitebuiltins',
      '_sre',
      '_stat',
      '_string',
      '_symtable',
      '_sysconfig',
      '_thread',
      '_tokenize',
      '_tracemalloc',
      '_typing',
      '_warnings',
      '_weakref',
      'abc',
      'atexit',
      'builtins',
      'codecs',
      'errno',
      'faulthandler',
      'gc',
      'genericpath',
      'io',
      'itertools',
      'marshal',
      'ntpath',
      'os',
      'posixpath',
      'runpy',
      'site',
      'stat',
      'sys',
      'time',
      'zipimport',
    ]);
  });

  it.each([
    ['sys.monitoring', true],
    ['os.path', true],
    ['logging.handlers', false],
    ['system', false],
  ])(
    'is told by the first part of its name: %s is in the interpreter: %s',
    (name, expected) => {
      // Arrange
      const module = name;

      // Act
      const found = isInterpreterModule(module);

      // Assert
      expect(found).toBe(expected);
    }
  );
});
