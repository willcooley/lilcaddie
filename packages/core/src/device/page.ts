/** A name a device may be enrolled under. */
export const DEVICE_NAME = /^[a-z0-9][a-z0-9._-]{0,39}$/;

export const DEVICE_PAGE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>lilcaddie</title>
    <link rel="stylesheet" href="/app.css" />
  </head>
  <body>
    <main>
      <p class="brand">lilcaddie</p>
      <h1 id="title">One moment</h1>
      <dl id="facts"></dl>
      <section id="residue" aria-label="What the run rested on" tabindex="0" hidden></section>
      <p id="status" role="status" aria-live="polite">Reading what is asked…</p>
      <button id="act" type="button" hidden></button>
      <p class="small">
        This page is served by your own machine. What it says is being
        approved is that machine’s account of it.
      </p>
    </main>
    <script src="/app.js"></script>
  </body>
</html>
`;

/** What the page this computer serves and the page on the website look alike in. */
export const PAGE_STYLE = `:root {
  color-scheme: light dark;
  font-family: system-ui, sans-serif;
  line-height: 1.5;
}
body {
  margin: 0;
}
main {
  max-width: 34rem;
  margin: 0 auto;
  padding: 1.5rem 1rem 3rem;
}
.brand {
  margin: 0;
  font-weight: 700;
  letter-spacing: 0.02em;
}
h1 {
  margin: 0.5rem 0 1rem;
  font-size: 1.4rem;
  line-height: 1.25;
}
dl {
  margin: 0 0 1rem;
}
dd {
  margin: 0;
  overflow-wrap: anywhere;
}
#status {
  margin: 1rem 0;
  font-weight: 600;
}
#status[data-tone='bad'] {
  color: #b42318;
}
#status[data-tone='good'] {
  color: #067647;
}
button {
  width: 100%;
  min-height: 3rem;
  padding: 0.75rem 1rem;
  border: 0;
  border-radius: 0.5rem;
  background: #1f4fd8;
  color: #fff;
  font: inherit;
  font-weight: 600;
}
button:disabled {
  opacity: 0.6;
}
@media (prefers-color-scheme: dark) {
  #status[data-tone='bad'] {
    color: #fda29b;
  }
  #status[data-tone='good'] {
    color: #75e0a7;
  }
}
`;

export const DEVICE_STYLE = `${PAGE_STYLE}dt {
  margin-top: 0.75rem;
  font-size: 0.8rem;
  opacity: 0.7;
}
#residue {
  max-height: 40vh;
  overflow-y: auto;
  padding: 0.75rem;
  border: 1px solid rgb(127 127 127 / 40%);
  border-radius: 0.5rem;
}
#residue p {
  margin: 0 0 0.25rem;
  overflow-wrap: anywhere;
}
button:focus-visible,
#residue:focus-visible {
  outline: 3px solid #f79009;
  outline-offset: 2px;
}
.small {
  margin-top: 2rem;
  font-size: 0.8rem;
  opacity: 0.7;
}
`;

/** What the scripts of both pages share. It stands inside the function each script is. */
export const PAGE_HELPERS = String.raw`  var title = document.getElementById('title');
  var status = document.getElementById('status');
  var facts = document.getElementById('facts');

  function say(text, tone) {
    status.textContent = text;
    status.dataset.tone = tone || '';
  }

  function binary(buffer) {
    var bytes = new Uint8Array(buffer);
    var text = '';
    for (var index = 0; index < bytes.length; index += 1) {
      text += String.fromCharCode(bytes[index]);
    }
    return text;
  }

  function base64(buffer) {
    return btoa(binary(buffer));
  }

  function base64Url(buffer) {
    return base64(buffer).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function bytesOf(text) {
    var decoded = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    var bytes = new Uint8Array(decoded.length);
    for (var index = 0; index < decoded.length; index += 1) {
      bytes[index] = decoded.charCodeAt(index);
    }
    return bytes;
  }

  function fingerprintOf(key) {
    return crypto.subtle.digest('SHA-256', key).then(function (digest) {
      var bytes = new Uint8Array(digest);
      var hex = '';
      for (var index = 0; index < 8; index += 1) {
        hex += ('0' + bytes[index].toString(16)).slice(-2);
      }
      return hex;
    });
  }

  function fact(label, value) {
    if (value === null || value === undefined || value === '') return;
    var term = document.createElement('dt');
    term.textContent = label;
    var detail = document.createElement('dd');
    detail.textContent = value;
    facts.appendChild(term);
    facts.appendChild(detail);
  }

  function makePasskey(rpId, name, challenge) {
    return navigator.credentials
      .create({
        publicKey: {
          rp: {id: rpId, name: 'lilcaddie'},
          user: {
            id: crypto.getRandomValues(new Uint8Array(16)),
            name: name,
            displayName: 'lilcaddie: ' + name,
          },
          challenge: challenge,
          pubKeyCredParams: [{type: 'public-key', alg: -7}],
          authenticatorSelection: {
            userVerification: 'required',
            residentKey: 'discouraged',
          },
          attestation: 'none',
          timeout: 120000,
        },
      })
      .then(function (made) {
        var key = made.response.getPublicKey();
        if (!key) throw new Error('This device did not return its public key.');
        return fingerprintOf(key).then(function (fingerprint) {
          return {
            made: made,
            fingerprint: fingerprint,
            publicKey: base64(key),
            algorithm: made.response.getPublicKeyAlgorithm(),
            credentialId: base64Url(made.rawId),
          };
        });
      });
  }

  function signWith(rpId, credentialId, challenge) {
    return navigator.credentials
      .get({
        publicKey: {
          challenge: challenge,
          rpId: rpId,
          allowCredentials: [
            {type: 'public-key', id: bytesOf(credentialId)},
          ],
          userVerification: 'required',
          timeout: 120000,
        },
      })
      .then(function (signed) {
        return {
          rawId: signed.rawId,
          proof: {
            authenticatorData: base64(signed.response.authenticatorData),
            clientDataJSON: base64(signed.response.clientDataJSON),
            signature: base64(signed.response.signature),
          },
        };
      });
  }

`;

export const DEVICE_SCRIPT = String.raw`(function () {
  'use strict';
${PAGE_HELPERS}  var act = document.getElementById('act');
  var residue = document.getElementById('residue');

  // Each line as text: a waiver's reason is an agent's words.
  function rested(lines) {
    for (var index = 0; index < lines.length; index += 1) {
      var line = document.createElement('p');
      line.textContent = lines[index];
      residue.appendChild(line);
    }
    residue.hidden = false;
  }

  function answer(body) {
    return fetch('/api/answer', {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify(body),
    }).then(function (response) {
      return response.json().then(function (json) {
        if (!response.ok) throw new Error(json.error || 'It was refused.');
        return json;
      });
    });
  }

  function enroll(task) {
    return makePasskey(task.rpId, task.summary.device, bytesOf(task.challenge))
      .then(function (passkey) {
        return answer({
          publicKey: passkey.publicKey,
          algorithm: passkey.algorithm,
          credentialId: passkey.credentialId,
          clientDataJSON: base64(passkey.made.response.clientDataJSON),
        }).then(function () {
          act.hidden = true;
          fact('Fingerprint of this device’s key', passkey.fingerprint);
          say(
            'A passkey was made. Compare the fingerprint above with the one in the terminal. If they are the same, confirm there.',
            'good'
          );
        });
      });
  }

  function approve(task) {
    return signWith(task.rpId, task.credentialId, bytesOf(task.challenge))
      .then(function (signed) {
        return answer({
          credentialId: base64Url(signed.rawId),
          authenticatorData: signed.proof.authenticatorData,
          clientDataJSON: signed.proof.clientDataJSON,
          signature: signed.proof.signature,
        });
      })
      .then(function (result) {
        act.hidden = true;
        say(
          'Approved. Run ' + result.run + ' is ' + result.status + '.' +
            (result.again ? ' Open this page again to see what waits next.' : ''),
          'good'
        );
      });
  }

  fetch('/api/task')
    .then(function (response) {
      return response.json().then(function (json) {
        if (!response.ok) throw new Error(json.error || 'This page could not be read.');
        return json;
      });
    })
    .then(function (task) {
      if (task.kind === 'idle') {
        title.textContent = 'Nothing to approve';
        fact('Device', task.summary.device);
        fact('Repository', task.summary.project);
        say(task.why + ' Open this page again when something waits.', '');
        return;
      }
      var enrolling = task.kind === 'enroll';
      title.textContent = enrolling
        ? 'Make this device an approver'
        : 'Approve this run';
      fact('Device', task.summary.device);
      fact('Repository', task.summary.project);
      fact('What the run is for', task.summary.goal);
      fact('Workflow', task.summary.loop);
      fact('Phase being approved', task.summary.phase);
      fact('Run', task.summary.run);
      fact('Note', task.summary.note);
      if (!enrolling) {
        if (!task.residue || !Array.isArray(task.residue.entries)) {
          say('This page was not sent what the run rested on, so it does not offer to approve it.', 'bad');
          return;
        }
        rested(task.residue.entries);
        if (task.residue.readable !== true) {
          say('What the run rested on could not be read, so this page does not offer to approve it.', 'bad');
          return;
        }
      }
      if (!window.PublicKeyCredential || !navigator.credentials) {
        say(
          'This browser has no passkeys here. A passkey works on an https page, or on localhost.',
          'bad'
        );
        return;
      }
      say(
        enrolling
          ? 'This makes a passkey on this device. Nothing is enrolled until you confirm it at the terminal.'
          : 'Approving records your approval of this phase, signed by this device.',
        ''
      );
      act.textContent = enrolling
        ? 'Make a passkey on this device'
        : 'Approve with this device';
      act.hidden = false;
      act.addEventListener('click', function () {
        act.disabled = true;
        (enrolling ? enroll(task) : approve(task)).catch(function (error) {
          act.disabled = false;
          say(String((error && error.message) || error), 'bad');
        });
      });
    })
    .catch(function (error) {
      say(String((error && error.message) || error), 'bad');
    });
})();
`;
