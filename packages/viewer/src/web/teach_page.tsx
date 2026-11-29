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
import {Card} from './overview.js';
import {PageFrame} from './pages.js';
import type {Route} from './route.js';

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
    <span className={`verdict tone-${mark.tone}`}>
      <StateIcon name={mark.icon} />
      <span>
        {mark.label}
        {detail !== undefined && <span className="quiet"> {detail}</span>}
      </span>
    </span>
  );
}

/** One figure with what it is and what it is measured against. */
function Figure({
  label,
  value,
  note,
  mark,
}: {
  readonly label: string;
  readonly value: string;
  readonly note: ReactNode;
  readonly mark?: Mark;
}): ReactElement {
  return (
    <div className="tile">
      <span className="tile-label">
        {mark !== undefined && (
          <span className={`tone-${mark.tone}`}>
            <StateIcon name={mark.icon} />
          </span>
        )}
        {label}
      </span>
      <span className="tile-figure">
        <span className="tile-value">{value}</span>
      </span>
      <span className="tile-note">{note}</span>
    </div>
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

/** A short stroke that keys a line in the legend and the readout. */
function LineKey({
  kind,
}: {
  readonly kind: 'student' | 'teacher' | 'needed';
}): ReactElement {
  return (
    <svg
      className={`line-key is-${kind}`}
      width="22"
      height="10"
      viewBox="0 0 22 10"
      aria-hidden="true"
    >
      <path d="M1 5h20" />
      {kind === 'student' && <circle cx="11" cy="5" r="3" />}
    </svg>
  );
}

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
    <div className="score-chart">
      <ul className="legend" aria-label="What the lines are">
        <li>
          <LineKey kind="student" /> Student
        </li>
        <li>
          <LineKey kind="teacher" /> Teacher
        </li>
        <li>
          <LineKey kind="needed" /> Needed to pass
        </li>
        <li className="quiet">
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            <circle className="point is-pass" cx="6" cy="6" r="4" />
          </svg>{' '}
          met
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            <circle className="point is-fail" cx="6" cy="6" r="4" />
          </svg>{' '}
          behind
        </li>
      </ul>
      <div className="score-plot">
        <svg
          viewBox={`0 0 ${CHART.width} ${CHART.height}`}
          role="img"
          aria-label={`The student scored ${shown(last.student)} at its last of ${count} measurement(s); the teacher scored ${shown(last.teacher)}, and the student needed ${shown(last.needed)}. The table below has every measurement.`}
        >
          {Y_TICKS.map(tick => (
            <g key={tick}>
              <path
                className="grid-line"
                d={`M${CHART.left} ${yOf(tick)}H${CHART.left + PLOT_WIDTH}`}
              />
              <text
                className="axis-label"
                x={CHART.left - 8}
                y={yOf(tick) + 4}
                textAnchor="end"
              >
                {tick.toFixed(2)}
              </text>
            </g>
          ))}
          <path
            className="level is-needed"
            d={`M${CHART.left} ${yOf(last.needed)}H${CHART.left + PLOT_WIDTH}`}
          />
          <path
            className="level is-teacher"
            d={`M${CHART.left} ${yOf(last.teacher)}H${CHART.left + PLOT_WIDTH}`}
          />
          <text className="level-label" x={labelX} y={yOf(last.teacher) - 5}>
            Teacher {shown(last.teacher)}
          </text>
          <text
            className="level-label is-soft"
            x={labelX}
            y={yOf(last.needed) + 14}
          >
            Needed {shown(last.needed)}
          </text>
          {at !== undefined && (
            <path
              className="crosshair"
              d={`M${at.x} ${CHART.top}V${CHART.top + PLOT_HEIGHT}`}
            />
          )}
          <path
            className="series"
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
                className={
                  point.measurement.pass ? 'point is-pass' : 'point is-fail'
                }
                cx={point.x}
                cy={point.y}
                r={hovered === index ? 6 : 4.5}
              />
              <text
                className="axis-label"
                x={point.x}
                y={CHART.top + PLOT_HEIGHT + 17}
                textAnchor="middle"
              >
                {index + 1}
              </text>
            </g>
          ))}
          <text
            className="point-label"
            x={points.at(-1)?.x ?? 0}
            y={labelY(points.at(-1)?.y ?? 0, last)}
            textAnchor={count === 1 ? 'middle' : 'end'}
          >
            {shown(last.student)}
          </text>
          <text
            className="axis-label"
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
              className="hit"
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
            className={
              at.x > CHART.left + PLOT_WIDTH / 2
                ? 'readout is-before'
                : 'readout'
            }
            style={{left: `${(at.x / CHART.width) * 100}%`}}
            role="status"
          >
            <p className="readout-head">
              Measurement {hovered + 1}
              <span className="quiet">
                {' '}
                · {at.measurement.phase} · {clockTime(at.measurement.at)}
              </span>
            </p>
            <dl>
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
                      <span className="quiet">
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
  );
}

/** Every measurement as a row: the chart's figures, readable without it. */
function MeasurementTable({
  measurements,
}: {
  readonly measurements: readonly MeasurementView[];
}): ReactElement {
  return (
    <div className="table-wrap">
      <table className="grid is-static">
        <thead>
          <tr>
            <th scope="col" className="is-number">
              #
            </th>
            <th scope="col">Phase</th>
            <th scope="col">When</th>
            <th scope="col" className="is-number">
              Student
            </th>
            <th scope="col" className="is-number">
              Teacher
            </th>
            <th scope="col" className="is-number">
              Needed
            </th>
            <th scope="col" className="is-number">
              Held-out tasks
            </th>
            <th scope="col">Result</th>
          </tr>
        </thead>
        <tbody>
          {measurements.map((measurement, index) => (
            <tr key={measurement.seq}>
              <th scope="row" className="is-number">
                {index + 1}
              </th>
              <td>{measurement.phase}</td>
              <td className="quiet" title={measurement.at}>
                {fullTime(measurement.at)}
              </td>
              <td className="is-number">{shown(measurement.student)}</td>
              <td className="is-number">{shown(measurement.teacher)}</td>
              <td className="is-number">{shown(measurement.needed)}</td>
              <td className="is-number">
                {measurement.studentHeldOut === null
                  ? '—'
                  : `${shown(measurement.studentHeldOut)}${
                      measurement.teacherHeldOut === null
                        ? ''
                        : ` of ${shown(measurement.teacherHeldOut)}`
                    }`}
              </td>
              <td>
                <Verdict
                  mark={
                    measurement.pass ? VERDICT_MARK.met : VERDICT_MARK.behind
                  }
                  detail={shortfall(measurement)}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ------------------------------------------------------------- the tasks

/** The trend's own units. */
const TREND = {width: 76, height: 22, pad: 4} as const;

/**
 * One task's score at each measurement, as a small line with no axis: its
 * shape only. The figures it is drawn from are in the readout it carries,
 * and the latest one is written out in the column beside it.
 */
function Trend({task}: {readonly task: TeachTaskView}): ReactElement {
  const scores = task.history;
  const known = scores.flatMap((score, index) =>
    score === null ? [] : [{score, index}]
  );
  if (known.length === 0) return <span className="quiet">—</span>;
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
      className="trend"
      width={TREND.width}
      height={TREND.height}
      viewBox={`0 0 ${TREND.width} ${TREND.height}`}
      role="img"
      aria-label={told}
    >
      <title>{told}</title>
      {task.teacher !== null && (
        <path
          className="trend-level"
          d={`M0 ${y(task.teacher)}H${TREND.width}`}
        />
      )}
      <path
        className="trend-line"
        d={known
          .map(
            (point, at) =>
              `${at === 0 ? 'M' : 'L'}${x(point.index)} ${y(point.score)}`
          )
          .join('')}
      />
      {last !== undefined && (
        <circle
          className="trend-end"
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
    <div className="table-wrap">
      <table className="grid is-static is-close">
        <thead>
          <tr>
            <th scope="col">Task</th>
            <th scope="col">Scored by</th>
            <th scope="col" className="is-number">
              Teacher
            </th>
            <th scope="col" className="is-number">
              Student
            </th>
            <th
              scope="col"
              title="The student's score at each measurement, against the teacher's"
            >
              Each measurement
            </th>
            <th scope="col">Assessment</th>
          </tr>
        </thead>
        <tbody>
          {tasks.map(task => (
            <tr key={task.id}>
              <th scope="row">{task.id}</th>
              <td className="quiet">
                {task.scoredBy === 'check' ? 'Command' : 'Judge'}
              </td>
              <td className="is-number">
                {task.teacher === null ? '—' : shown(task.teacher)}
              </td>
              <td className="is-number">
                {task.student === null ? '—' : shown(task.student)}
              </td>
              <td>
                <Trend task={task} />
              </td>
              <td>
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
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// -------------------------------------------------------------- the diff

const SIGN: Readonly<Record<DiffLineView['kind'], string>> = {
  same: ' ',
  added: '+',
  removed: '−',
};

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
          className={`diff-row is-${line.kind}`}
        >
          <span className="diff-number">{line.before ?? ''}</span>
          <span className="diff-number">{line.after ?? ''}</span>
          <span className="diff-sign" aria-label={line.kind}>
            {SIGN[line.kind]}
          </span>
          <span className="diff-text">{line.text}</span>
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
    <div className="diff" role="group" aria-label="Lines removed and added">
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
            className="diff-fold"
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
      <p className="teach-run">
        <span className="quiet">Teaching</span>{' '}
        <code>{run.target ?? 'no instruction file yet'}</code>
        <span className="quiet">
          {' '}
          · {run.loop} run, {run.status}, in its {run.phase} phase · started{' '}
          {fullTime(run.startedAt)}
        </span>
        <button
          type="button"
          className="card-link"
          onClick={() => {
            go({page: 'runs', run: run.runId});
          }}
        >
          Open the run
        </button>
      </p>

      <div className="tiles is-four">
        <Figure
          label="Student against teacher"
          value={
            last === undefined
              ? '—'
              : `${last.student >= last.teacher ? '+' : '−'}${shown(Math.abs(last.student - last.teacher))}`
          }
          mark={assessment}
          note={
            last === undefined
              ? assessment.label
              : `${assessment.label} · needed within ${shown(last.teacher - last.needed)}`
          }
        />
        <Figure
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
        <Figure
          label="Teacher"
          value={run.teacher === null ? '—' : shown(run.teacher.all)}
          note={
            run.teacher === null
              ? 'Not measured yet'
              : `The bar, over ${run.tasks.length} task${run.tasks.length === 1 ? '' : 's'}`
          }
        />
        <Figure
          label="Held-out tasks"
          value={
            last === undefined || last.studentHeldOut === null
              ? '—'
              : shown(last.studentHeldOut)
          }
          mark={
            heldOutMet === null
              ? undefined
              : heldOutMet
                ? VERDICT_MARK.met
                : VERDICT_MARK.behind
          }
          note={
            last === undefined || last.teacherHeldOut === null
              ? run.teacher?.heldOut == null
                ? 'None held out, or not measured'
                : `The teacher scored ${shown(run.teacher.heldOut)}`
              : `The teacher scored ${shown(last.teacherHeldOut)} · answers withheld`
          }
        />
      </div>

      <Card
        title="Score by measurement"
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
          <p className="card-empty">
            {run.teacher === null
              ? 'No model has been run yet. The teacher is measured in the baseline phase, once a person has approved the benchmark.'
              : `The teacher scored ${shown(run.teacher.all)}. The student is measured when the teach phase first calls for it.`}
          </p>
        ) : (
          <>
            <ScoreChart measurements={run.measurements} />
            <MeasurementTable measurements={run.measurements} />
          </>
        )}
      </Card>

      <Card
        title="Assessment by task"
        className="span-7"
        aside={
          run.tasks.length === 0
            ? undefined
            : `${met} of ${visible.length} met · ${run.tasks.length - visible.length} held out`
        }
      >
        {run.tasks.length === 0 ? (
          <p className="card-empty">
            The benchmark is not written yet, or cannot be read.
          </p>
        ) : (
          <TaskTable tasks={run.tasks} />
        )}
      </Card>

      <Card title="Lessons, round by round" className="span-5">
        {run.lessons === null ? (
          <p className="card-empty">
            No round has been written down. A round is recorded in{' '}
            <code>lessons.md</code> after each measurement that finds the
            student behind.
          </p>
        ) : (
          <pre className="lessons">{run.lessons}</pre>
        )}
      </Card>

      <Card
        title="Instructions: before and after"
        aside={
          run.instructions === null ? undefined : (
            <span className="diff-summary">
              <span className="diff-count is-added">
                +{run.instructions.added}
              </span>
              <span className="diff-count is-removed">
                −{run.instructions.removed}
              </span>
              <span>lines</span>
              {run.instructions.asMeasured !== null && (
                <span
                  className={`chip tone-${run.instructions.asMeasured ? 'proceed' : 'caution'}`}
                  title={
                    run.instructions.asMeasured
                      ? 'The file on disk is the one the student was last measured with.'
                      : 'The file was edited after the student was last measured, so the scores above are for an earlier version of it.'
                  }
                >
                  {run.instructions.asMeasured
                    ? '✓ As last measured'
                    : '! Changed since it was measured'}
                </span>
              )}
            </span>
          )
        }
      >
        {run.instructions === null ? (
          <p className="card-empty">
            The instructions as they were are kept when the teacher is measured.
            Until then there is nothing to compare with.
          </p>
        ) : run.instructions.added + run.instructions.removed === 0 ? (
          <p className="card-empty">
            <code>{run.target}</code> is as it was before the teaching began.
          </p>
        ) : (
          <>
            <InstructionDiff lines={run.instructions.lines} />
            {run.instructions.truncated && (
              <p className="card-empty">
                The file is longer than what is compared here. Lines past the
                first 1,500 are not shown.
              </p>
            )}
          </>
        )}
      </Card>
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
    <PageFrame
      title="Teach"
      lead="A cheaper student model taught to match a stronger teacher: both scores on the same benchmark, every time looprig measured, and what was changed in the instructions to close the gap."
      toolbar={
        teach.runs.length > 1 ? (
          <div className="chips" role="group" aria-label="Which run">
            <span className="chips-name">Run</span>
            {teach.runs.map(found => (
              <button
                key={found.runId}
                type="button"
                className={found === run ? 'chip-button is-on' : 'chip-button'}
                aria-pressed={found === run}
                title={found.goal ?? found.runId}
                onClick={() => {
                  go({page: 'teach', run: found.runId});
                }}
              >
                {found.slug ?? found.runId}
                <span className="count">
                  {ASSESSMENT_MARK[found.assessment].label.toLowerCase()}
                </span>
              </button>
            ))}
          </div>
        ) : undefined
      }
    >
      {run === undefined ? (
        <Card title="No model has been taught here yet">
          <p className="card-empty">
            Install the flow with <code>looprig flow install teach</code>,
            giving it the command that runs the teacher model and the one that
            runs the student. Then start a run on an instruction file:{' '}
            <code>looprig start teach --goal "&lt;the file&gt;"</code>, or{' '}
            <code>/looprig-teach &lt;the file&gt;</code> in your harness.
          </p>
        </Card>
      ) : (
        <RunDashboard key={run.runId} run={run} go={go} />
      )}
    </PageFrame>
  );
}
