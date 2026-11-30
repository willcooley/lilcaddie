/**
 * The Teach page: one run that teaches a student model, as a dashboard.
 *
 *   how it stands    the student's score against the teacher's, and what it
 *                    needed, each marked met or behind
 *   by measurement   the student's score every time looprig measured it, as
 *                    a line climbing toward the teacher's
 *   by task          where the student still loses to the teacher
 *   the file         the instruction file now, against how it was before
 *
 * Every figure here was recorded by a gate when it ran the models; the page
 * computes nothing but the layout.
 *
 * Built from the page kit (kit.tsx) and Untitled UI components (ui/), in
 * looprig's theme. The chart and the small trend lines are drawn here, in
 * the theme's colours.
 */
import type {Tone} from '@looprig/shared/theme';
import {useState, type ReactElement, type ReactNode} from 'react';

import type {
  DiffLineView,
  MeasurementView,
  TaskVerdict,
  TeachAssessment,
  TeachRunView,
  TeachTaskView,
  TeachView,
} from '../api.js';
import {foldUnchanged} from './fold.js';
import {clockTime, fullTime} from './format.js';
import {StateIcon, type StateIconName} from './icons.js';
import {
  Empty,
  Filters,
  Metric,
  Metrics,
  Page,
  PageHeader,
  Section,
  StandingMark,
  TONE_TEXT,
  ToneBadge,
} from './kit.js';
import type {Route} from './route.js';
import {
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  cx,
} from './ui/index.js';

type Go = (route: Route) => void;

/** Scores are compared with this much give, as the gates compare them. */
const EPSILON = 1e-9;

/** A score as it is shown: 0.85. */
const shown = (score: number): string => score.toFixed(2);

/** A mark: a tone, the icon that carries it without colour, and the words. */
interface Mark {
  readonly tone: Tone;
  readonly icon: StateIconName;
  readonly label: string;
}

const ASSESSMENT_MARK: Readonly<Record<TeachAssessment, Mark>> = {
  meets: {tone: 'proceed', icon: 'done', label: 'Meets the teacher'},
  behind: {tone: 'danger', icon: 'stopped', label: 'Behind the teacher'},
  baseline: {tone: 'unlit', icon: 'idle', label: 'Student not measured yet'},
  unmeasured: {tone: 'unlit', icon: 'idle', label: 'Nothing measured yet'},
};

const VERDICT_MARK: Readonly<Record<TaskVerdict, Mark>> = {
  met: {tone: 'proceed', icon: 'done', label: 'Met'},
  behind: {tone: 'danger', icon: 'stopped', label: 'Behind'},
  withheld: {tone: 'unlit', icon: 'idle', label: 'Held out'},
  unmeasured: {tone: 'unlit', icon: 'idle', label: 'Not measured'},
};

/**
 * What a measurement that fell short fell short on, in words that follow
 * "Behind"; undefined for one that passed, or that was behind over every
 * task. A student level with the teacher overall can still be sent back by
 * the held-out tasks, and the line on the chart does not show that.
 */
function shortfall(measurement: MeasurementView): string | undefined {
  if (measurement.pass) return undefined;
  const overall = measurement.student + EPSILON >= measurement.needed;
  const heldOut =
    measurement.studentHeldOut === null ||
    measurement.neededHeldOut === null ||
    measurement.studentHeldOut + EPSILON >= measurement.neededHeldOut;
  return overall && !heldOut ? 'on the held-out tasks alone' : undefined;
}

/** A verdict as an icon and words: never a colour alone. */
function Verdict({
  mark,
  detail,
}: {
  readonly mark: Mark;
  /** What follows the label, e.g. how far behind. */
  readonly detail?: string;
}): ReactElement {
  return (
    <StandingMark
      tone={mark.tone}
      icon={mark.icon}
      className="font-medium whitespace-nowrap"
    >
      {mark.label}
      {detail !== undefined && (
        <span className="font-normal text-tertiary"> {detail}</span>
      )}
    </StandingMark>
  );
}

/** A mark's icon in its tone, for beside a figure's label. */
function markIcon(mark: Mark | undefined): ReactNode {
  return mark === undefined ? undefined : (
    <span className={TONE_TEXT[mark.tone]}>
      <StateIcon name={mark.icon} />
    </span>
  );
}

/** Code within a sentence: a file, a command. */
function Code({children}: {readonly children: ReactNode}): ReactElement {
  return (
    <code className="rounded-md bg-tertiary px-1.5 py-0.5 font-mono text-[0.88em] break-words text-primary">
      {children}
    </code>
  );
}

/** A sentence in place of what a part of the page has nothing of yet. */
function Nothing({
  children,
  padded = false,
}: {
  readonly children: ReactNode;
  /** Inside a section that has no padding of its own. */
  readonly padded?: boolean;
}): ReactElement {
  return (
    <p
      className={cx(
        'max-w-3xl text-sm break-words text-tertiary',
        padded && 'p-4 sm:p-6'
      )}
    >
      {children}
    </p>
  );
}

// ------------------------------------------------------------- the chart

/** The chart's own units; it is drawn once and scaled to the card. */
const CHART = {
  width: 760,
  height: 260,
  left: 40,
  /** Room for the labels the two level lines carry at their ends. */
  right: 118,
  top: 20,
  bottom: 36,
} as const;
const PLOT_WIDTH = CHART.width - CHART.left - CHART.right;
const PLOT_HEIGHT = CHART.height - CHART.top - CHART.bottom;
const Y_TICKS = [0, 0.25, 0.5, 0.75, 1] as const;

const yOf = (score: number): number =>
  CHART.top + (1 - Math.min(1, Math.max(0, score))) * PLOT_HEIGHT;
const xOf = (index: number, count: number): number =>
  CHART.left +
  (count === 1 ? PLOT_WIDTH / 2 : (index / (count - 1)) * PLOT_WIDTH);

/** Room a label needs to clear a line or a point beside it. */
const LABEL_CLEARANCE = 20;

/**
 * Where the last point's value is written: under the point, or under the two
 * level lines when they are in the way, or above everything when that would
 * run into the axis.
 */
function labelY(pointY: number, last: MeasurementView): number {
  const lines = [yOf(last.teacher), yOf(last.needed)];
  const under =
    Math.max(
      pointY,
      ...lines.filter(line => Math.abs(line - pointY) < LABEL_CLEARANCE)
    ) + LABEL_CLEARANCE;
  return under < CHART.top + PLOT_HEIGHT - 4
    ? under
    : Math.min(pointY, ...lines) - 10;
}

/**
 * How each of the chart's three lines is drawn. One series, in looprig's
 * colour; the two levels it is read against are structure, so they are drawn
 * in the inks of structure and told apart by their dashes and their labels.
 */
const LINE_STROKE = {
  student: 'stroke-accent',
  teacher: 'stroke-track',
  needed: 'stroke-soft',
} as const;

/** A short stroke that keys a line in the legend and the readout. */
function LineKey({
  kind,
}: {
  readonly kind: keyof typeof LINE_STROKE;
}): ReactElement {
  return (
    <svg
      className={cx('shrink-0 fill-none', LINE_STROKE[kind])}
      width="22"
      height="10"
      viewBox="0 0 22 10"
      strokeWidth="2"
      strokeLinecap="round"
      strokeDasharray={kind === 'needed' ? '4 4' : undefined}
      aria-hidden="true"
    >
      <path d="M1 5h20" />
      {kind === 'student' && (
        <circle className="fill-accent stroke-panel" cx="11" cy="5" r="3" />
      )}
    </svg>
  );
}

/**
 * A point of the chart. Met is a filled point, behind a hollow one: the
 * shape says it, on the one colour the series has.
 */
const POINT = {
  pass: 'fill-accent stroke-panel',
  fail: 'fill-panel stroke-accent',
} as const;

/** The small figures along the chart's axes, in the chart's own units. */
const AXIS_LABEL = 'fill-soft text-[11px] tabular-nums';

/**
 * The student's score at each measurement, against two level lines: what the
 * teacher scored, and what the student needed. One axis, from 0 to 1.
 */
function ScoreChart({
  measurements,
}: {
  readonly measurements: readonly MeasurementView[];
}): ReactElement {
  const [hovered, setHovered] = useState<number | null>(null);
  const count = measurements.length;
  const last = measurements.at(-1);
  if (last === undefined) return <></>;
  const points = measurements.map((measurement, index) => ({
    measurement,
    x: xOf(index, count),
    y: yOf(measurement.student),
  }));
  const labelX = CHART.left + PLOT_WIDTH + 10;
  const column = count === 1 ? PLOT_WIDTH : PLOT_WIDTH / (count - 1);
  const at = hovered === null ? undefined : points[hovered];
  return (
    <div className="min-w-0 border-b border-secondary px-4 pt-4 pb-2 sm:px-6">
      <ul
        className="mb-2 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-secondary"
        aria-label="What the lines are"
      >
        <li className="inline-flex items-center gap-1.5">
          <LineKey kind="student" /> Student
        </li>
        <li className="inline-flex items-center gap-1.5">
          <LineKey kind="teacher" /> Teacher
        </li>
        <li className="inline-flex items-center gap-1.5">
          <LineKey kind="needed" /> Needed to pass
        </li>
        <li className="inline-flex items-center gap-1.5 text-tertiary">
          <svg
            width="12"
            height="12"
            viewBox="0 0 12 12"
            strokeWidth="2"
            aria-hidden="true"
          >
            <circle className={POINT.pass} cx="6" cy="6" r="4" />
          </svg>{' '}
          met
          <svg
            width="12"
            height="12"
            viewBox="0 0 12 12"
            strokeWidth="2"
            aria-hidden="true"
          >
            <circle className={POINT.fail} cx="6" cy="6" r="4" />
          </svg>{' '}
          behind
        </li>
      </ul>
      {/* On a narrow screen the chart keeps a width it can be read at, and
          is moved sideways in its own place. */}
      <div className="overflow-x-auto">
        <div className="relative max-w-[980px] min-w-[620px]">
          <svg
            className="block h-auto w-full overflow-visible"
            viewBox={`0 0 ${CHART.width} ${CHART.height}`}
            role="img"
            aria-label={`The student scored ${shown(last.student)} at its last of ${count} measurement(s); the teacher scored ${shown(last.teacher)}, and the student needed ${shown(last.needed)}. The table below has every measurement.`}
          >
            {Y_TICKS.map(tick => (
              <g key={tick}>
                <path
                  className="stroke-rule"
                  strokeWidth="1"
                  d={`M${CHART.left} ${yOf(tick)}H${CHART.left + PLOT_WIDTH}`}
                />
                <text
                  className={AXIS_LABEL}
                  x={CHART.left - 8}
                  y={yOf(tick) + 4}
                  textAnchor="end"
                >
                  {tick.toFixed(2)}
                </text>
              </g>
            ))}
            <path
              className="fill-none stroke-soft"
              strokeWidth="1.5"
              strokeDasharray="5 5"
              d={`M${CHART.left} ${yOf(last.needed)}H${CHART.left + PLOT_WIDTH}`}
            />
            <path
              className="fill-none stroke-track"
              strokeWidth="1.5"
              d={`M${CHART.left} ${yOf(last.teacher)}H${CHART.left + PLOT_WIDTH}`}
            />
            <text
              className="fill-ink text-xs font-semibold tabular-nums"
              x={labelX}
              y={yOf(last.teacher) - 5}
            >
              Teacher {shown(last.teacher)}
            </text>
            <text
              className="fill-soft text-xs font-medium tabular-nums"
              x={labelX}
              y={yOf(last.needed) + 14}
            >
              Needed {shown(last.needed)}
            </text>
            {at !== undefined && (
              <path
                className="stroke-unlit"
                strokeWidth="1"
                d={`M${at.x} ${CHART.top}V${CHART.top + PLOT_HEIGHT}`}
              />
            )}
            <path
              className="fill-none stroke-accent"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              d={points
                .map(
                  (point, index) =>
                    `${index === 0 ? 'M' : 'L'}${point.x} ${point.y}`
                )
                .join('')}
            />
            {points.map((point, index) => (
              <g key={point.measurement.seq}>
                <circle
                  className={point.measurement.pass ? POINT.pass : POINT.fail}
                  strokeWidth="2"
                  cx={point.x}
                  cy={point.y}
                  r={hovered === index ? 6 : 4.5}
                />
                <text
                  className={AXIS_LABEL}
                  x={point.x}
                  y={CHART.top + PLOT_HEIGHT + 17}
                  textAnchor="middle"
                >
                  {index + 1}
                </text>
              </g>
            ))}
            <text
              className="fill-ink text-xs font-semibold tabular-nums"
              x={points.at(-1)?.x ?? 0}
              y={labelY(points.at(-1)?.y ?? 0, last)}
              textAnchor={count === 1 ? 'middle' : 'end'}
            >
              {shown(last.student)}
            </text>
            <text
              className={AXIS_LABEL}
              x={CHART.left + PLOT_WIDTH / 2}
              y={CHART.height - 3}
              textAnchor="middle"
            >
              Measurement
            </text>
            {points.map((point, index) => (
              // The whole column answers the pointer, not the 9px mark.
              <rect
                key={point.measurement.seq}
                className="fill-transparent outline-hidden focus-visible:stroke-accent focus-visible:stroke-[1.5]"
                x={Math.max(CHART.left, point.x - column / 2)}
                y={CHART.top}
                width={
                  Math.min(CHART.left + PLOT_WIDTH, point.x + column / 2) -
                  Math.max(CHART.left, point.x - column / 2)
                }
                height={PLOT_HEIGHT}
                tabIndex={0}
                aria-label={`Measurement ${index + 1}: student ${shown(point.measurement.student)}, ${point.measurement.pass ? 'met' : 'behind'}`}
                onPointerEnter={() => {
                  setHovered(index);
                }}
                onPointerLeave={() => {
                  setHovered(null);
                }}
                onFocus={() => {
                  setHovered(index);
                }}
                onBlur={() => {
                  setHovered(null);
                }}
              />
            ))}
          </svg>
          {at !== undefined && hovered !== null && (
            <div
              className={cx(
                'pointer-events-none absolute top-1.5 z-10 min-w-48 rounded-lg bg-primary px-3 py-2.5 text-xs text-primary shadow-lg ring-1 ring-secondary',
                at.x > CHART.left + PLOT_WIDTH / 2
                  ? '-translate-x-[calc(100%+0.75rem)]'
                  : 'translate-x-3'
              )}
              style={{left: `${(at.x / CHART.width) * 100}%`}}
              role="status"
            >
              <p className="mb-1.5 font-semibold">
                Measurement {hovered + 1}
                <span className="font-normal text-tertiary">
                  {' '}
                  · {at.measurement.phase} · {clockTime(at.measurement.at)}
                </span>
              </p>
              <dl className="mb-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 [&>dd]:text-right [&>dd]:font-semibold [&>dd]:tabular-nums [&>dt]:flex [&>dt]:items-center [&>dt]:gap-1.5 [&>dt]:text-tertiary">
                <dt>
                  <LineKey kind="student" /> Student
                </dt>
                <dd>{shown(at.measurement.student)}</dd>
                <dt>
                  <LineKey kind="teacher" /> Teacher
                </dt>
                <dd>{shown(at.measurement.teacher)}</dd>
                <dt>
                  <LineKey kind="needed" /> Needed
                </dt>
                <dd>{shown(at.measurement.needed)}</dd>
                {at.measurement.studentHeldOut !== null && (
                  <>
                    <dt>Held-out tasks</dt>
                    <dd>
                      {shown(at.measurement.studentHeldOut)}
                      {at.measurement.teacherHeldOut !== null && (
                        <span className="font-normal text-tertiary">
                          {' '}
                          of {shown(at.measurement.teacherHeldOut)}
                        </span>
                      )}
                    </dd>
                  </>
                )}
              </dl>
              <Verdict
                mark={
                  at.measurement.pass ? VERDICT_MARK.met : VERDICT_MARK.behind
                }
                detail={shortfall(at.measurement)}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * A cell that holds a figure: its digits in columns, never broken. Such a
 * cell and its heading are set to the right.
 */
const FIGURE_CELL = 'whitespace-nowrap text-secondary tabular-nums';

/** Every measurement as a row: the chart's figures, readable without it. */
function MeasurementTable({
  measurements,
}: {
  readonly measurements: readonly MeasurementView[];
}): ReactElement {
  return (
    <Table aria-label="Every measurement" size="sm">
      <TableHeader>
        <TableHead isRowHeader label="#" align="right" />
        <TableHead label="Phase" />
        <TableHead label="When" />
        <TableHead label="Student" align="right" />
        <TableHead label="Teacher" align="right" />
        <TableHead label="Needed" align="right" />
        <TableHead label="Held-out tasks" align="right" />
        <TableHead label="Result" />
      </TableHeader>
      <TableBody>
        {measurements.map((measurement, index) => (
          <TableRow key={measurement.seq}>
            <TableCell
              align="right"
              className="font-semibold text-primary tabular-nums"
            >
              {index + 1}
            </TableCell>
            <TableCell className="whitespace-nowrap text-secondary">
              {measurement.phase}
            </TableCell>
            <TableCell className="whitespace-nowrap">
              <span title={measurement.at}>{fullTime(measurement.at)}</span>
            </TableCell>
            <TableCell align="right" className={FIGURE_CELL}>
              {shown(measurement.student)}
            </TableCell>
            <TableCell align="right" className={FIGURE_CELL}>
              {shown(measurement.teacher)}
            </TableCell>
            <TableCell align="right" className={FIGURE_CELL}>
              {shown(measurement.needed)}
            </TableCell>
            <TableCell align="right" className={FIGURE_CELL}>
              {measurement.studentHeldOut === null
                ? '—'
                : `${shown(measurement.studentHeldOut)}${
                    measurement.teacherHeldOut === null
                      ? ''
                      : ` of ${shown(measurement.teacherHeldOut)}`
                  }`}
            </TableCell>
            <TableCell>
              <Verdict
                mark={measurement.pass ? VERDICT_MARK.met : VERDICT_MARK.behind}
                detail={shortfall(measurement)}
              />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

// ------------------------------------------------------------- the tasks

/** The trend's own units. */
const TREND = {width: 76, height: 22, pad: 4} as const;

/**
 * One task's score at each measurement, as a small line with no axis: its
 * shape only, the line in looprig's colour and the teacher's level in the
 * ink of structure, as on the chart above. The figures it is drawn from are
 * in the readout it carries, and the latest one is written out in the column
 * beside it.
 */
function Trend({task}: {readonly task: TeachTaskView}): ReactElement {
  const scores = task.history;
  const known = scores.flatMap((score, index) =>
    score === null ? [] : [{score, index}]
  );
  if (known.length === 0) return <span className="text-tertiary">—</span>;
  const x = (index: number): number =>
    TREND.pad +
    (scores.length === 1
      ? (TREND.width - 2 * TREND.pad) / 2
      : (index / (scores.length - 1)) * (TREND.width - 2 * TREND.pad));
  const y = (score: number): number =>
    TREND.pad +
    (1 - Math.min(1, Math.max(0, score))) * (TREND.height - 2 * TREND.pad);
  const told = `Student, measurement by measurement: ${scores.map(score => (score === null ? 'not recorded' : shown(score))).join(', ')}`;
  const last = known.at(-1);
  return (
    <svg
      className="block overflow-visible"
      width={TREND.width}
      height={TREND.height}
      viewBox={`0 0 ${TREND.width} ${TREND.height}`}
      role="img"
      aria-label={told}
    >
      <title>{told}</title>
      {task.teacher !== null && (
        <path
          className="stroke-track opacity-70"
          strokeWidth="1"
          strokeDasharray="2 2"
          d={`M0 ${y(task.teacher)}H${TREND.width}`}
        />
      )}
      <path
        className="fill-none stroke-accent"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        d={known
          .map(
            (point, at) =>
              `${at === 0 ? 'M' : 'L'}${x(point.index)} ${y(point.score)}`
          )
          .join('')}
      />
      {last !== undefined && (
        <circle
          className="fill-accent"
          cx={x(last.index)}
          cy={y(last.score)}
          r="2.5"
        />
      )}
    </svg>
  );
}

function TaskTable({
  tasks,
}: {
  readonly tasks: readonly TeachTaskView[];
}): ReactElement {
  return (
    <Table aria-label="Assessment by task" size="sm">
      <TableHeader>
        <TableHead isRowHeader label="Task" />
        <TableHead label="Scored by" />
        <TableHead label="Teacher" align="right" />
        <TableHead label="Student" align="right" />
        <TableHead
          label="Each measurement"
          tooltip="The student's score at each measurement, against the teacher's"
        />
        <TableHead label="Assessment" />
      </TableHeader>
      <TableBody>
        {tasks.map(task => (
          <TableRow key={task.id}>
            <TableCell className="min-w-32 font-medium break-words text-primary">
              {task.id}
            </TableCell>
            <TableCell className="whitespace-nowrap">
              {task.scoredBy === 'check' ? 'Command' : 'Judge'}
            </TableCell>
            <TableCell align="right" className={FIGURE_CELL}>
              {task.teacher === null ? '—' : shown(task.teacher)}
            </TableCell>
            <TableCell align="right" className={FIGURE_CELL}>
              {task.student === null ? '—' : shown(task.student)}
            </TableCell>
            <TableCell>
              <Trend task={task} />
            </TableCell>
            <TableCell>
              <Verdict
                mark={VERDICT_MARK[task.verdict]}
                detail={
                  task.verdict === 'behind' &&
                  task.student !== null &&
                  task.teacher !== null
                    ? `by ${shown(task.teacher - task.student)}`
                    : undefined
                }
              />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

// -------------------------------------------------------------- the diff

const SIGN: Readonly<Record<DiffLineView['kind'], string>> = {
  same: ' ',
  added: '+',
  removed: '−',
};

/** The sign in the gutter says added or removed; the wash repeats it. */
const DIFF_WASH: Readonly<Record<DiffLineView['kind'], string>> = {
  same: '',
  added: 'bg-proceed/15',
  removed: 'bg-danger/10',
};

const DIFF_SIGN: Readonly<Record<DiffLineView['kind'], string>> = {
  same: 'text-tertiary',
  added: 'text-success-primary',
  removed: 'text-error-primary',
};

/** A line's columns: its number before, its number after, its sign, itself. */
const DIFF_COLUMNS =
  'grid min-w-0 grid-cols-[2rem_2rem_1.25rem_minmax(0,1fr)] sm:grid-cols-[2.75rem_2.75rem_1.375rem_minmax(0,1fr)]';
const DIFF_NUMBER = 'pr-2 text-right text-quaternary tabular-nums select-none';

function DiffRows({
  lines,
}: {
  readonly lines: readonly DiffLineView[];
}): ReactElement {
  return (
    <>
      {lines.map(line => (
        <div
          key={`${line.before ?? 'x'}:${line.after ?? 'x'}`}
          className={cx(DIFF_COLUMNS, DIFF_WASH[line.kind])}
        >
          <span className={DIFF_NUMBER}>{line.before ?? ''}</span>
          <span className={DIFF_NUMBER}>{line.after ?? ''}</span>
          <span
            className={cx(
              'text-center font-bold select-none',
              DIFF_SIGN[line.kind]
            )}
            aria-label={line.kind}
          >
            {SIGN[line.kind]}
          </span>
          <span className="pr-4 wrap-anywhere whitespace-pre-wrap text-primary">
            {line.text}
          </span>
        </div>
      ))}
    </>
  );
}

/** The instruction file now against how it was, as one column of lines. */
function InstructionDiff({
  lines,
}: {
  readonly lines: readonly DiffLineView[];
}): ReactElement {
  const [opened, setOpened] = useState<ReadonlySet<number>>(new Set());
  return (
    <div
      className="py-1.5 font-mono text-xs leading-5"
      role="group"
      aria-label="Lines removed and added"
    >
      {foldUnchanged(lines).map(stretch =>
        !stretch.folded || opened.has(stretch.key) ? (
          <DiffRows
            key={`${stretch.lines[0]?.before ?? 'x'}:${stretch.lines[0]?.after ?? 'x'}`}
            lines={stretch.lines}
          />
        ) : (
          <button
            key={`fold:${stretch.key}`}
            type="button"
            className="my-1 block min-h-10 w-full cursor-pointer border-y border-secondary bg-secondary px-4 text-left font-body text-xs font-medium text-tertiary transition duration-100 hover:text-brand-secondary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring sm:pl-28"
            onClick={() => {
              setOpened(new Set([...opened, stretch.key]));
            }}
          >
            Show {stretch.lines.length} unchanged line
            {stretch.lines.length === 1 ? '' : 's'}
          </button>
        )
      )}
    </div>
  );
}

// -------------------------------------------------------------- the page

function RunDashboard({
  run,
  go,
}: {
  readonly run: TeachRunView;
  readonly go: Go;
}): ReactElement {
  const first = run.measurements[0];
  const last = run.measurements.at(-1);
  const assessment = ASSESSMENT_MARK[run.assessment];
  const visible = run.tasks.filter(task => !task.holdout);
  const met = visible.filter(task => task.verdict === 'met').length;
  const heldOutMet =
    last === undefined ||
    last.studentHeldOut === null ||
    last.neededHeldOut === null
      ? null
      : last.studentHeldOut + EPSILON >= last.neededHeldOut;
  return (
    <>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-tertiary">
        <span>Teaching</span>
        <Code>{run.target ?? 'no instruction file yet'}</Code>
        <span className="min-w-0 break-words">
          · {run.loop} run, {run.status}, in its {run.phase} phase · started{' '}
          {fullTime(run.startedAt)}
        </span>
        <Button
          color="link-color"
          size="md"
          onPress={() => {
            go({page: 'runs', run: run.runId});
          }}
        >
          Open the run
        </Button>
      </p>

      <Metrics>
        <Metric
          label="Student against teacher"
          value={
            last === undefined
              ? '—'
              : `${last.student >= last.teacher ? '+' : '−'}${shown(Math.abs(last.student - last.teacher))}`
          }
          icon={markIcon(assessment)}
          note={
            last === undefined
              ? assessment.label
              : `${assessment.label} · needed within ${shown(last.teacher - last.needed)}`
          }
        />
        <Metric
          label="Student"
          value={last === undefined ? '—' : shown(last.student)}
          note={
            last === undefined || first === undefined
              ? 'Not measured yet'
              : run.measurements.length === 1
                ? `Needed ${shown(last.needed)} · measured once`
                : `Needed ${shown(last.needed)} · began at ${shown(first.student)}`
          }
        />
        <Metric
          label="Teacher"
          value={run.teacher === null ? '—' : shown(run.teacher.all)}
          note={
            run.teacher === null
              ? 'Not measured yet'
              : `The bar, over ${run.tasks.length} task${run.tasks.length === 1 ? '' : 's'}`
          }
        />
        <Metric
          label="Held-out tasks"
          value={
            last === undefined || last.studentHeldOut === null
              ? '—'
              : shown(last.studentHeldOut)
          }
          icon={markIcon(
            heldOutMet === null
              ? undefined
              : heldOutMet
                ? VERDICT_MARK.met
                : VERDICT_MARK.behind
          )}
          note={
            last === undefined || last.teacherHeldOut === null
              ? run.teacher?.heldOut == null
                ? 'None held out, or not measured'
                : `The teacher scored ${shown(run.teacher.heldOut)}`
              : `The teacher scored ${shown(last.teacherHeldOut)} · answers withheld`
          }
        />
      </Metrics>

      <Section
        title="Score by measurement"
        flush
        aside={
          run.measurements.length === 0
            ? undefined
            : `${run.measurements.length} measurement${run.measurements.length === 1 ? '' : 's'}${
                run.refusals > 0
                  ? ` · ${run.refusals} asked for without a model being run`
                  : ''
              }`
        }
      >
        {run.measurements.length === 0 ? (
          <Nothing padded>
            {run.teacher === null
              ? 'No model has been run yet. The teacher is measured in the baseline phase, once a person has approved the benchmark.'
              : `The teacher scored ${shown(run.teacher.all)}. The student is measured when the teach phase first calls for it.`}
          </Nothing>
        ) : (
          <>
            <ScoreChart measurements={run.measurements} />
            <MeasurementTable measurements={run.measurements} />
          </>
        )}
      </Section>

      <div className="grid min-w-0 gap-6 xl:grid-cols-12">
        <Section
          title="Assessment by task"
          className="xl:col-span-7"
          flush
          aside={
            run.tasks.length === 0
              ? undefined
              : `${met} of ${visible.length} met · ${run.tasks.length - visible.length} held out`
          }
        >
          {run.tasks.length === 0 ? (
            <Nothing padded>
              The benchmark is not written yet, or cannot be read.
            </Nothing>
          ) : (
            <TaskTable tasks={run.tasks} />
          )}
        </Section>

        <Section title="Lessons, round by round" className="xl:col-span-5">
          {run.lessons === null ? (
            <Nothing>
              No round has been written down. A round is recorded in{' '}
              <Code>lessons.md</Code> after each measurement that finds the
              student behind.
            </Nothing>
          ) : (
            <pre className="max-h-[420px] overflow-auto font-mono text-xs leading-5 wrap-anywhere whitespace-pre-wrap text-secondary">
              {run.lessons}
            </pre>
          )}
        </Section>
      </div>

      <Section
        title="Instructions: before and after"
        flush
        aside={
          run.instructions === null ? undefined : (
            <>
              <span className="font-semibold text-success-primary tabular-nums">
                +{run.instructions.added}
              </span>
              <span className="font-semibold text-error-primary tabular-nums">
                −{run.instructions.removed}
              </span>
              <span>lines</span>
              {run.instructions.asMeasured !== null && (
                <span
                  title={
                    run.instructions.asMeasured
                      ? 'The file on disk is the one the student was last measured with.'
                      : 'The file was edited after the student was last measured, so the scores above are for an earlier version of it.'
                  }
                >
                  <ToneBadge
                    tone={run.instructions.asMeasured ? 'proceed' : 'caution'}
                    dot={false}
                  >
                    {run.instructions.asMeasured
                      ? '✓ As last measured'
                      : '! Changed since it was measured'}
                  </ToneBadge>
                </span>
              )}
            </>
          )
        }
      >
        {run.instructions === null ? (
          <Nothing padded>
            The instructions as they were are kept when the teacher is measured.
            Until then there is nothing to compare with.
          </Nothing>
        ) : run.instructions.added + run.instructions.removed === 0 ? (
          <Nothing padded>
            <Code>{run.target}</Code> is as it was before the teaching began.
          </Nothing>
        ) : (
          <>
            <InstructionDiff lines={run.instructions.lines} />
            {run.instructions.truncated && (
              <Nothing padded>
                The file is longer than what is compared here. Lines past the
                first 1,500 are not shown.
              </Nothing>
            )}
          </>
        )}
      </Section>
    </>
  );
}

/** Runs that teach a student model: one of them, as a dashboard. */
export function TeachPage({
  teach,
  selected,
  go,
}: {
  readonly teach: TeachView;
  /** The run asked for in the address, or null for the newest. */
  readonly selected: string | null;
  readonly go: Go;
}): ReactElement {
  const run =
    teach.runs.find(found => found.runId === selected) ?? teach.runs[0];
  return (
    <Page wide>
      <PageHeader
        title="Teach"
        lead="A cheaper student model taught to match a stronger teacher: both scores on the same benchmark, every time looprig measured, and what was changed in the instructions to close the gap."
      >
        {teach.runs.length > 1 && (
          <Filters
            label="Which run"
            name="Run"
            all={null}
            value={run?.runId ?? null}
            onChange={picked => {
              if (picked !== null) go({page: 'teach', run: picked});
            }}
            choices={teach.runs.map(found => ({
              value: found.runId,
              label: (
                <span title={found.goal ?? found.runId}>
                  {found.slug ?? found.runId}{' '}
                  <span className="font-normal text-tertiary">
                    {ASSESSMENT_MARK[found.assessment].label.toLowerCase()}
                  </span>
                </span>
              ),
            }))}
          />
        )}
      </PageHeader>
      {run === undefined ? (
        <Section>
          <Empty title="No model has been taught here yet">
            Install the flow with <Code>looprig flow install teach</Code>,
            giving it the command that runs the teacher model and the one that
            runs the student. Then start a run on an instruction file:{' '}
            <Code>looprig start teach --goal "&lt;the file&gt;"</Code>, or{' '}
            <Code>/looprig-teach &lt;the file&gt;</Code> in your harness.
          </Empty>
        </Section>
      ) : (
        <RunDashboard key={run.runId} run={run} go={go} />
      )}
    </Page>
  );
}
