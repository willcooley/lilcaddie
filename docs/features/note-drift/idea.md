# Notes that no longer match the code

## Problem

lilcaddie gives every new session what earlier sessions wrote down: the notes a person approved about the application, and the memories kept along the way. Many of them name a place in the code, such as a file or a function. The code moves on and the notes do not. Today a memory tied to one file is marked as possibly out of date when that file changes, and nothing more: a memory that names a file in its text, a file that has been deleted or renamed, or a function that is gone, is handed to the next session as if it were still true. In this repository every session is shown a memory about a function in one file, marked as possibly out of date because the file changed; a second memory names a function and its file only in its text, and carries no mark whatever happens to either. A note that is wrong is worse than no note, because the session trusts it.

## Who it is for

The person who looks after a repository, who runs the health check to learn what needs attention and has no way to see which notes have drifted. And the agent in the next session, which is better served by ten notes that are true than twelve of which two are not.

## Success looks like

- The health check lists each approved note and each memory that names a file or a symbol that no longer exists, saying which note, what it names and that it is gone.
- It says what to do with each: correct the note, or retire it, and how.
- A repository whose notes all still match is told so in one line.
- The check is cheap enough to run every time, and it does not report a note for naming something that was never part of the code, such as a command or a word in a sentence.
- A repository with no map of its code is told the check could not be made, not that all is well.

## Out of scope

- Correcting or retiring a note by itself. The check reports; a person decides, as with every other change to approved notes.
- Judging whether a note is still true in what it says about a place that does exist. Only whether the place exists.
- Notes kept by a harness outside lilcaddie, such as a harness's own memory files.
- Documents of the repository (the guide, the READMEs). This is about what lilcaddie itself hands to a session.
- Changing what a session is shown at its start. Marking a drifted note where it is shown may follow later.
