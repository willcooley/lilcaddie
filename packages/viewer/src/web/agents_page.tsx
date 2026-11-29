/**
 * The Agents page: who the agents are, who has been talking to whom, which
 * tasks were handed over, and what was said.
 *
 * The diagram puts each agent on a ring and draws one line between any two
 * that have exchanged messages, with an arrowhead for each direction used.
 * The line the newest message travelled moves. Like the workflow diagram it
 * is a picture of state: nothing in it can be dragged or connected.
 */
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import {useMemo, useState, type ReactElement} from 'react';

import type {
  AgentLinkView,
  AgentMessageView,
  AgentView,
  AgentsView,
} from '../api.js';
import {fullTime} from './format.js';
import {Card} from './overview.js';
import {Command} from './command.js';
import {PageFrame} from './pages.js';
import type {Route} from './route.js';

type Go = (route: Route) => void;

/** The least room the ring is given, and how much each agent adds to it. */
const RING_MIN = 150;
const RING_PER_AGENT = 46;
/** An agent's card, so that the ring is centred on cards, not corners. */
const CARD_WIDTH = 196;
const CARD_HEIGHT = 58;
/** Room left around the diagram when it is fitted to its frame. */
const FIT = {padding: 0.18, maxZoom: 1} as const;

/** The four sides a line can leave or reach a card by. */
const SIDES = ['top', 'right', 'bottom', 'left'] as const;
type Side = (typeof SIDES)[number];

const SIDE_POSITION: Readonly<Record<Side, Position>> = {
  top: Position.Top,
  right: Position.Right,
  bottom: Position.Bottom,
  left: Position.Left,
};

const OPPOSITE: Readonly<Record<Side, Side>> = {
  top: 'bottom',
  right: 'left',
  bottom: 'top',
  left: 'right',
};

type AgentData = Record<string, unknown> & {
  readonly agent: AgentView;
  readonly selected: boolean;
};
type AgentNode = Node<AgentData, 'agent'>;

function AgentCard({data}: NodeProps<AgentNode>): ReactElement {
  const {agent, selected} = data;
  return (
    <div className={selected ? 'agent is-selected' : 'agent'}>
      {SIDES.map(side => (
        <Handle
          key={`out-${side}`}
          type="source"
          position={SIDE_POSITION[side]}
          id={`out-${side}`}
        />
      ))}
      {SIDES.map(side => (
        <Handle
          key={`in-${side}`}
          type="target"
          position={SIDE_POSITION[side]}
          id={`in-${side}`}
        />
      ))}
      <h3 className="agent-name">{agent.name}</h3>
      <p className="agent-counts">
        sent {agent.sent} · received {agent.received}
      </p>
    </div>
  );
}

const NODE_TYPES = {agent: AgentCard};

/** Where each agent's card goes: evenly round a ring, the first at the top. */
function ring(
  agents: readonly AgentView[]
): Map<string, {x: number; y: number}> {
  const radius =
    agents.length < 2
      ? 0
      : Math.max(RING_MIN, (agents.length * RING_PER_AGENT) / 2 + RING_MIN / 2);
  return new Map(
    agents.map((agent, index) => {
      const angle = (index / agents.length) * 2 * Math.PI - Math.PI / 2;
      return [
        agent.name,
        {x: Math.cos(angle) * radius, y: Math.sin(angle) * radius},
      ];
    })
  );
}

/** The side of a card at `from` that faces a card at `to`. */
function facing(
  from: {x: number; y: number},
  to: {x: number; y: number}
): Side {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left';
  return dy > 0 ? 'bottom' : 'top';
}

/** The words on a line: how many messages went each way. */
function pairLabel(
  there: AgentLinkView | undefined,
  back: AgentLinkView | undefined
): string {
  const forward = there?.messages ?? 0;
  const backward = back?.messages ?? 0;
  if (backward === 0) return String(forward);
  if (forward === 0) return String(backward);
  return `${forward} ⇄ ${backward}`;
}

function layout(
  view: AgentsView,
  selected: string | null
): {nodes: AgentNode[]; edges: Edge[]} {
  const places = ring(view.agents);
  const nodes: AgentNode[] = view.agents.map(agent => {
    const place = places.get(agent.name) ?? {x: 0, y: 0};
    return {
      id: agent.name,
      type: 'agent',
      position: {x: place.x - CARD_WIDTH / 2, y: place.y - CARD_HEIGHT / 2},
      data: {agent, selected: agent.name === selected},
    };
  });

  const newest = view.links[0];
  const drawn = new Set<string>();
  const edges: Edge[] = [];
  for (const link of view.links) {
    // One line for a pair, whichever of them spoke; the first agent by name
    // is its source, so the line is the same whichever link is met first.
    const [first, second] = [link.from, link.to].sort();
    if (first === undefined || second === undefined) continue;
    const id = `${first}\n${second}`;
    if (drawn.has(id) || first === second) continue;
    drawn.add(id);
    const there = view.links.find(l => l.from === first && l.to === second);
    const back = view.links.find(l => l.from === second && l.to === first);
    const side = facing(
      places.get(first) ?? {x: 0, y: 0},
      places.get(second) ?? {x: 0, y: 0}
    );
    const involved =
      selected === null || first === selected || second === selected;
    edges.push({
      id,
      source: first,
      sourceHandle: `out-${side}`,
      target: second,
      targetHandle: `in-${OPPOSITE[side]}`,
      type: 'straight',
      label: pairLabel(there, back),
      // The line the newest message travelled.
      animated:
        newest !== undefined &&
        [newest.from, newest.to].sort().join('\n') === id,
      className: involved ? 'talk' : 'talk is-quiet',
      ...(there === undefined
        ? {}
        : {markerEnd: {type: MarkerType.ArrowClosed}}),
      ...(back === undefined
        ? {}
        : {markerStart: {type: MarkerType.ArrowClosed}}),
    });
  }
  return {nodes, edges};
}

function Message({
  message,
  go,
}: {
  readonly message: AgentMessageView;
  readonly go: Go;
}): ReactElement {
  const agentLink = (name: string): ReactElement => (
    <a
      className="card-link"
      href={`#/agents/${encodeURIComponent(name)}`}
      onClick={event => {
        event.preventDefault();
        go({page: 'agents', agent: name});
      }}
    >
      {name}
    </a>
  );
  return (
    <li id={`message-${message.seq}`}>
      <p className="record-meta">
        <span>#{message.seq}</span>
        <span title={fullTime(message.createdAt)}>
          {fullTime(message.createdAt)}
        </span>
        <span>
          {agentLink(message.from)} → {agentLink(message.to)}
        </span>
        <span title="The interface that recorded it, and the caller it knew">
          through {message.sentBy}
        </span>
        {message.taskId !== null && <span>task {message.taskId}</span>}
        {message.contextId !== null && <span>context {message.contextId}</span>}
        {message.replyTo !== null && (
          <span>
            answers{' '}
            <a href={`#message-${message.replyTo}`}>#{message.replyTo}</a>
          </span>
        )}
        {message.chars > message.body.length && (
          <span>
            first {message.body.length} of {message.chars} characters
          </span>
        )}
      </p>
      <p className="prompt-text">{message.body}</p>
    </li>
  );
}

/** The agents, their messages and the tasks handed between them. */
export function AgentsPage({
  agents: view,
  selected,
  go,
}: {
  readonly agents: AgentsView;
  /** The agent whose messages are shown, or null for everyone's. */
  readonly selected: string | null;
  readonly go: Go;
}): ReactElement {
  const [task, setTask] = useState<string | null>(null);
  const {nodes, edges} = useMemo(
    () => layout(view, selected),
    [view, selected]
  );
  const shown = view.messages.filter(
    message =>
      (selected === null ||
        message.from === selected ||
        message.to === selected) &&
      (task === null || message.taskId === task)
  );
  const select = (name: string | null): void => {
    go({page: 'agents', agent: name === selected ? null : name});
  };

  return (
    <PageFrame
      title="Agents"
      lead="What agents have said to each other through looprig, in any harness: who is talking to whom, which tasks were handed over, and the messages. A message is a claim by its sender; only a gate says work is done."
    >
      {view.listening === null ? (
        <p className="notice tone-caution page-notice">
          No hub is running, so messages are recorded and nobody is told of them
          as they are sent. Start one in a terminal that stays open:{' '}
          <Command text="looprig hub" />
        </p>
      ) : (
        <p className="notice tone-proceed page-notice">
          The hub is running, with {view.listening} listening. A message is
          handed to whoever listens as the name it is for, as it is recorded.
        </p>
      )}

      {view.messages.length === 0 ? (
        <Card title="Messages">
          <p className="card-empty">
            No agent has sent a message yet. An agent sends one with the{' '}
            <code>agent_send</code> tool; a person, with{' '}
            <code>looprig hub send &lt;to&gt; &lt;text&gt;</code>.
          </p>
        </Card>
      ) : (
        <>
          <Card
            title="Who is talking to whom"
            aside={`${view.agents.length} agents · the newest ${view.messages.length} messages`}
            className="span-7"
          >
            <div className="agents-diagram">
              <ReactFlow
                nodes={nodes}
                edges={edges}
                nodeTypes={NODE_TYPES}
                fitView
                fitViewOptions={FIT}
                minZoom={0.3}
                maxZoom={1.5}
                nodesDraggable={false}
                nodesConnectable={false}
                edgesFocusable={false}
                onNodeClick={(_event, node) => {
                  select(node.id);
                }}
                onPaneClick={() => {
                  if (selected !== null) select(null);
                }}
                aria-label="Agents, and the messages between them"
              >
                <Background
                  variant={BackgroundVariant.Dots}
                  gap={18}
                  size={1}
                />
                <Controls showInteractive={false} position="bottom-right" />
              </ReactFlow>
            </div>
          </Card>

          <Card title="Agents" className="span-5">
            <div className="table-wrap">
              <table className="grid">
                <thead>
                  <tr>
                    <th scope="col">Agent</th>
                    <th scope="col" className="is-number">
                      Sent
                    </th>
                    <th scope="col" className="is-number">
                      Received
                    </th>
                    <th scope="col">Last heard</th>
                  </tr>
                </thead>
                <tbody>
                  {view.agents.map(agent => (
                    <tr
                      key={agent.name}
                      className={agent.name === selected ? 'is-on' : undefined}
                      aria-selected={agent.name === selected}
                      onClick={() => {
                        select(agent.name);
                      }}
                    >
                      <td>{agent.name}</td>
                      <td className="is-number">{agent.sent}</td>
                      <td className="is-number">{agent.received}</td>
                      <td className="quiet" title={fullTime(agent.lastAt)}>
                        {fullTime(agent.lastAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card
            title="Tasks handed over"
            aside="Messages that name the same task"
          >
            {view.tasks.length === 0 ? (
              <p className="card-empty">
                No message has named a task. One that does, with{' '}
                <code>task_id</code>, starts a row here: who handed it to whom,
                and whether they have answered.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="grid">
                  <thead>
                    <tr>
                      <th scope="col">Task</th>
                      <th scope="col">Handed by</th>
                      <th scope="col">To</th>
                      <th scope="col">Standing</th>
                      <th scope="col" className="is-number">
                        Messages
                      </th>
                      <th scope="col">Last message</th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.tasks.map(handed => (
                      <tr
                        key={handed.id}
                        className={handed.id === task ? 'is-on' : undefined}
                        aria-selected={handed.id === task}
                        onClick={() => {
                          setTask(handed.id === task ? null : handed.id);
                        }}
                      >
                        <td>{handed.id}</td>
                        <td>{handed.from}</td>
                        <td>{handed.to}</td>
                        <td>
                          <span
                            className={
                              handed.answered
                                ? 'chip tone-proceed'
                                : 'chip tone-caution'
                            }
                          >
                            {handed.answered ? 'Answered' : 'No answer yet'}
                          </span>
                        </td>
                        <td className="is-number">{handed.messages}</td>
                        <td className="quiet" title={fullTime(handed.lastAt)}>
                          {fullTime(handed.lastAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card
            title={
              selected === null
                ? 'Messages'
                : `Messages to and from ${selected}`
            }
            aside={
              <>
                {task !== null && (
                  <button
                    type="button"
                    className="chip-button is-on"
                    onClick={() => {
                      setTask(null);
                    }}
                  >
                    task {task} ×
                  </button>
                )}{' '}
                Showing {shown.length} of {view.messages.length}, newest first
              </>
            }
          >
            {shown.length === 0 ? (
              <p className="card-empty">
                No message matches. Choose another agent or task, or none.
              </p>
            ) : (
              <ol className="record-list">
                {shown.map(message => (
                  <Message key={message.seq} message={message} go={go} />
                ))}
              </ol>
            )}
          </Card>
        </>
      )}
    </PageFrame>
  );
}
