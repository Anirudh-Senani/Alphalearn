import type { CodeTestCase, SandboxRunResult, SandboxTestOutcome } from '../../shared/types.ts';

/**
 * Lightweight stripper for common TypeScript syntax so simple TS exercises
 * can run directly in the isolated JS browser sandbox without shipping a heavy compiler.
 */
function stripLightweightTypeScript(code: string): string {
  return code
    // Remove import/export keywords if learner added them
    .replace(/^\s*export\s+(default\s+)?/gm, '')
    .replace(/^\s*import\s+.*?;?\s*$/gm, '')
    // Remove standalone interface / type aliases (single-line or simple blocks)
    .replace(/^\s*interface\s+\w+[^{]*\{[^}]*\}\s*$/gm, '')
    .replace(/^\s*type\s+\w+\s*=\s*[^;]+;\s*$/gm, '')
    // Strip simple parameter/variable/return annotations like `: number[]`, `: string | null`
    .replace(
      /(\b(?:const|let|var)\s+\w+)\s*:\s*[^=;]+(?=\s*=)/g,
      '$1',
    )
    .replace(
      /(\bfunction\s+\w+\s*\([^)]*\))\s*:\s*[A-Za-z0-9_<>\[\]|\s,{}?]+(?=\s*\{)/g,
      '$1',
    )
    .replace(
      /(\([^)]*\))\s*:\s*[A-Za-z0-9_<>\[\]|\s,{}?]+(?=\s*=>)/g,
      '$1',
    )
    .replace(
      /(\(|,\s*)(\w+)\??\s*:\s*[A-Za-z0-9_<>\[\]|\s{}]+(?=[,)=])/g,
      '$1$2',
    )
    .replace(/\s+as\s+[A-Za-z0-9_<>\[\]|]+/g, '');
}

const SANDBOX_SRCDOC = `<!doctype html>
<html>
<head><meta charset="utf-8" /></head>
<body>
<script>
window.addEventListener('message', function(event) {
  var data = event.data;
  if (!data || data.type !== 'EPISTEME_RUN') return;
  var runId = data.runId;
  var userCode = data.userCode || '';
  var testCases = Array.isArray(data.testCases) ? data.testCases : [];
  var logs = [];
  var origConsole = {
    log: function() {
      var args = Array.prototype.slice.call(arguments).map(function(a) {
        try { return typeof a === 'string' ? a : JSON.stringify(a); }
        catch (_) { return String(a); }
      });
      logs.push(args.join(' '));
    }
  };

  function deepEqual(a, b) {
    if (a === b) return true;
    if (Number.isNaN(a) && Number.isNaN(b)) return true;
    if (typeof a !== typeof b || a === null || b === null) return false;
    if (Array.isArray(a) && Array.isArray(b)) {
      if (a.length !== b.length) return false;
      for (var i = 0; i < a.length; i++) {
        if (!deepEqual(a[i], b[i])) return false;
      }
      return true;
    }
    if (typeof a === 'object') {
      var ka = Object.keys(a);
      var kb = Object.keys(b);
      if (ka.length !== kb.length) return false;
      for (var j = 0; j < ka.length; j++) {
        if (!Object.prototype.hasOwnProperty.call(b, ka[j])) return false;
        if (!deepEqual(a[ka[j]], b[ka[j]])) return false;
      }
      return true;
    }
    return false;
  }

  function assert(cond, msg) {
    if (!cond) throw new Error(msg || 'Assertion failed');
  }

  function assertEqual(actual, expected, msg) {
    if (!deepEqual(actual, expected)) {
      var detail = (msg ? msg + ' — ' : '') + 'Expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual);
      throw new Error(detail);
    }
  }

  var outcomes = [];
  var topError = undefined;

  try {
    var harness = [
      'var console = __console;',
      userCode,
      'return (function() {',
      '  var __results = [];',
      '  for (var __i = 0; __i < __tests.length; __i++) {',
      '    var __t = __tests[__i];',
      '    try {',
      '      if (__t.assertionCode) {',
      '        eval(__t.assertionCode);',
      '      }',
      '      __results.push({ testId: __t.id, name: __t.name, passed: true, message: "Passed" });',
      '    } catch (__err) {',
      '      __results.push({ testId: __t.id, name: __t.name, passed: false, message: __err && __err.message ? __err.message : String(__err) });',
      '    }',
      '  }',
      '  return __results;',
      '})();'
    ].join('\\n');

    var fn = new Function('__console', '__tests', 'assert', 'assertEqual', 'deepEqual', harness);
    outcomes = fn(origConsole, testCases, assert, assertEqual, deepEqual) || [];
  } catch (err) {
    topError = err && err.message ? err.message : String(err);
    outcomes = testCases.map(function(t) {
      return { testId: t.id, name: t.name, passed: false, message: 'Runtime/syntax error: ' + topError };
    });
  }

  window.parent.postMessage({
    type: 'EPISTEME_RESULT',
    runId: runId,
    logs: logs.slice(0, 60),
    error: topError,
    outcomes: outcomes
  }, '*');
});
window.parent.postMessage({ type: 'EPISTEME_READY' }, '*');
</script>
</body>
</html>`;

export function runInBrowserSandbox(
  codeFiles: Record<string, string>,
  testCases: CodeTestCase[],
  language: string = 'javascript',
  timeoutMs: number = 3000,
): Promise<SandboxRunResult> {
  return new Promise((resolve) => {
    const runId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const combinedRaw = Object.values(codeFiles).join('\n\n');
    const isTs = language.toLowerCase() === 'typescript' || language.toLowerCase() === 'ts';
    const preparedCode = isTs
      ? stripLightweightTypeScript(combinedRaw)
      : combinedRaw.replace(/^\s*export\s+(default\s+)?/gm, '');

    const iframe = document.createElement('iframe');
    iframe.setAttribute('sandbox', 'allow-scripts');
    iframe.style.display = 'none';
    iframe.srcdoc = SANDBOX_SRCDOC;

    let finished = false;
    let timer: number | undefined;

    const cleanup = () => {
      if (timer !== undefined) window.clearTimeout(timer);
      window.removeEventListener('message', handleMessage);
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    };

    const finish = (result: SandboxRunResult) => {
      if (finished) return;
      finished = true;
      cleanup();
      resolve(result);
    };

    const handleMessage = (event: MessageEvent) => {
      if (event.source !== iframe.contentWindow) return;
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'EPISTEME_READY') {
        iframe.contentWindow?.postMessage(
          {
            type: 'EPISTEME_RUN',
            runId,
            userCode: preparedCode,
            testCases: testCases.map((t) => ({
              id: t.id,
              name: t.name,
              assertionCode: t.assertionCode || '',
            })),
          },
          '*',
        );
      } else if (msg.type === 'EPISTEME_RESULT' && msg.runId === runId) {
        const outcomes: SandboxTestOutcome[] = Array.isArray(msg.outcomes) ? msg.outcomes : [];
        const passedCount = outcomes.filter((o) => o.passed).length;
        finish({
          ranInBrowser: true,
          language,
          passedCount,
          totalCount: outcomes.length,
          logs: Array.isArray(msg.logs) ? msg.logs : [],
          error: typeof msg.error === 'string' ? msg.error : undefined,
          outcomes,
        });
      }
    };

    window.addEventListener('message', handleMessage);
    document.body.appendChild(iframe);

    timer = window.setTimeout(() => {
      finish({
        ranInBrowser: true,
        language,
        passedCount: 0,
        totalCount: testCases.length,
        logs: [],
        error: `Execution timed out after ${timeoutMs}ms (check for infinite loops).`,
        outcomes: testCases.map((t) => ({
          testId: t.id,
          name: t.name,
          passed: false,
          message: 'Timed out',
        })),
      });
    }, timeoutMs);
  });
}
