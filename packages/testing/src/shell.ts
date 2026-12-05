const WINDOWS = process.platform === 'win32';

export function exitWith(code: number): string {
  return `exit ${code}`;
}

export function printThenExit(text: string, code: number): string {
  // Quoted for sh, where a parenthesis in the text is otherwise a syntax error; cmd prints quotes, so it gets none.
  return WINDOWS
    ? `echo ${text}&& exit ${code}`
    : `echo '${text}' && exit ${code}`;
}

export function sleepFor(seconds: number): string {
  return WINDOWS ? `ping -n ${seconds + 1} 127.0.0.1 >nul` : `sleep ${seconds}`;
}

export function writeToFile(file: string, text: string): string {
  return `echo ${text}> ${file}`;
}

export function printEnv(name: string): string {
  return WINDOWS ? `echo %${name}%` : `echo $${name}`;
}

export function printFile(file: string): string {
  return WINDOWS ? `type "${file}"` : `cat "${file}"`;
}

export function printFileIgnoringArguments(file: string): string {
  return WINDOWS ? `type "${file}" & rem` : `cat "${file}" #`;
}

export function fileContains(file: string, text: string): string {
  return WINDOWS
    ? `findstr /C:"${text}" "${file}" >nul`
    : `grep -q "${text}" "${file}"`;
}
