import {XIcon} from 'lucide-react';
import {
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
import {
  CommandLine,
  Empty,
  Notice,
  Page,
  PageHeader,
  RowPick,
  Section,
  TableCard,
  TableCardHeader,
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
  TableRowHead,
  cx,
} from './ui/index.js';

type Go = (route: Route) => void;

const RING_MIN = 150;
const RING_PER_AGENT = 46;
const CARD_WIDTH = 196;
const CARD_HEIGHT = 58;
const FIT = {padding: 0.18, maxZoom: 1} as const;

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
    <div
      className={cx(
        'w-[196px] cursor-pointer rounded-xl bg-card px-3 py-2.5 shadow-xs ring-1 transition duration-100',
        selected ? 'ring-2 ring-primary' : 'ring-border hover:ring-input'
      )}
    >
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
      <h3 className="truncate font-mono text-sm font-semibold text-foreground">
        {agent.name}
      </h3>
      <p className="mt-0.5 text-xs text-muted-foreground">
        sent {agent.sent} · received {agent.received}
      </p>
    </div>
  );
}

const NODE_TYPES = {agent: AgentCard};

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

function facing(
  from: {x: number; y: number},
  to: {x: number; y: number}
): Side {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left';
  return dy > 0 ? 'bottom' : 'top';
}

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
      animated:
        newest !== undefined &&
        [newest.from, newest.to].sort().join('\n') === id,
      className: involved ? 'dw-talk' : 'dw-talk dw-talk-quiet',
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

const LINK =
  'font-semibold text-accent-strong underline decoration-transparent underline-offset-3 hover:decoration-current';

const ROW = 'cursor-pointer data-selected:bg-primary/8';

function Message({
  message,
  go,
}: {
  readonly message: AgentMessageView;
  readonly go: Go;
}): ReactElement {
  const agentLink = (name: string): ReactElement => (
    <a
      className={cx(LINK, 'font-mono break-all')}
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
    <li id={`message-${message.seq}`} className="min-w-0 px-4 py-3.5 sm:px-6">
      <p className="flex min-w-0 flex-wrap gap-x-3.5 gap-y-0.5 text-xs text-muted-foreground">
        <span className="tabular-nums">#{message.seq}</span>
        <span title={fullTime(message.createdAt)}>
          {fullTime(message.createdAt)}
        </span>
        <span className="min-w-0">
          {agentLink(message.from)} → {agentLink(message.to)}
        </span>
        <span
          className="min-w-0 break-words"
          title="The interface that recorded it, and the caller it knew"
        >
          through {message.sentBy}
        </span>
        {message.taskId !== null && (
          <span className="min-w-0 break-all">task {message.taskId}</span>
        )}
        {message.contextId !== null && (
          <span className="min-w-0 break-all">context {message.contextId}</span>
        )}
        {message.replyTo !== null && (
          <span>
            answers{' '}
            <a className={LINK} href={`#message-${message.replyTo}`}>
              #{message.replyTo}
            </a>
          </span>
        )}
        {message.chars > message.body.length && (
          <span>
            first {message.body.length} of {message.chars} characters
          </span>
        )}
      </p>
      <p className="mt-1 text-sm [overflow-wrap:anywhere] whitespace-pre-wrap text-foreground">
        {message.body}
      </p>
    </li>
  );
}

export function AgentsPage({
  agents: view,
  selected,
  go,
}: {
  readonly agents: AgentsView;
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
    <Page>
      <PageHeader
        title="Agents"
        lead="What agents have said to each other through lilcaddie, in any harness: who is talking to whom, which tasks were handed over, and the messages. A message is a claim by its sender; only a gate says work is done."
      />

      {view.listening === null ? (
        <Notice tone="caution">
          No hub is running, so messages are recorded and nobody is told of them
          as they are sent. Start one in a terminal that stays open:{' '}
          <CommandLine text="lilcaddie hub" />
        </Notice>
      ) : (
        <Notice tone="proceed">
          The hub is running, with {view.listening} listening. A message is
          handed to whoever listens as the name it is for, as it is recorded.
        </Notice>
      )}

      {view.messages.length === 0 ? (
        <Section title="Messages">
          <Empty title="No agent has sent a message yet.">
            An agent sends one with the{' '}
            <code className="font-mono text-secondary-foreground">
              agent_send
            </code>{' '}
            tool; a person, with{' '}
            <code className="font-mono break-words text-secondary-foreground">
              lilcaddie hub send &lt;to&gt; &lt;text&gt;
            </code>
            .
          </Empty>
        </Section>
      ) : (
        <>
          <div className="flex min-w-0 flex-col gap-6 lg:flex-row lg:items-start">
            <Section
              title="Who is talking to whom"
              aside={`${view.agents.length} agents · the newest ${view.messages.length} messages`}
              flush
              className="lg:flex-7"
            >
              <div className="dw-agents h-[clamp(300px,46vh,460px)] bg-background">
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
                  <Controls showInteractive={false} position="bottom-right" />
                </ReactFlow>
              </div>
            </Section>

            <TableCard className="min-w-0 lg:flex-5">
              <TableCardHeader title="Agents" />
              <Table aria-label="Agents">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Agent</TableHead>
                    <TableHead align="right">Sent</TableHead>
                    <TableHead align="right">Received</TableHead>
                    <TableHead>Last heard</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {view.agents.map(agent => (
                    <TableRow
                      key={agent.name}
                      className={ROW}
                      data-selected={selected === agent.name ? '' : undefined}
                      onClick={() => {
                        go({
                          page: 'agents',
                          agent: selected === agent.name ? null : agent.name,
                        });
                      }}
                    >
                      <TableRowHead className="font-mono font-medium break-all text-foreground">
                        <RowPick picked={selected === agent.name}>
                          {agent.name}
                        </RowPick>
                      </TableRowHead>
                      <TableCell align="right" className="tabular-nums">
                        {agent.sent}
                      </TableCell>
                      <TableCell align="right" className="tabular-nums">
                        {agent.received}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <span title={fullTime(agent.lastAt)}>
                          {fullTime(agent.lastAt)}
                        </span>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableCard>
          </div>

          <TableCard className="min-w-0">
            <TableCardHeader
              title="Tasks handed over"
              description="Messages that name the same task"
            />
            {view.tasks.length === 0 ? (
              <Empty title="No message has named a task.">
                One that does, with{' '}
                <code className="font-mono text-secondary-foreground">
                  task_id
                </code>
                , starts a row here: who handed it to whom, and whether they
                have answered.
              </Empty>
            ) : (
              <Table aria-label="Tasks handed over">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Task</TableHead>
                    <TableHead>Handed by</TableHead>
                    <TableHead>To</TableHead>
                    <TableHead>Standing</TableHead>
                    <TableHead align="right">Messages</TableHead>
                    <TableHead>Last message</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {view.tasks.map(handed => (
                    <TableRow
                      key={handed.id}
                      className={ROW}
                      data-selected={task === handed.id ? '' : undefined}
                      onClick={() => {
                        setTask(task === handed.id ? null : handed.id);
                      }}
                    >
                      <TableRowHead className="font-mono font-medium break-all text-foreground">
                        <RowPick picked={task === handed.id}>
                          {handed.id}
                        </RowPick>
                      </TableRowHead>
                      <TableCell className="font-mono">{handed.from}</TableCell>
                      <TableCell className="font-mono">{handed.to}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        <ToneBadge
                          tone={handed.answered ? 'proceed' : 'caution'}
                        >
                          {handed.answered ? 'Answered' : 'No answer yet'}
                        </ToneBadge>
                      </TableCell>
                      <TableCell align="right" className="tabular-nums">
                        {handed.messages}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <span title={fullTime(handed.lastAt)}>
                          {fullTime(handed.lastAt)}
                        </span>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </TableCard>

          <Section
            title={
              selected === null
                ? 'Messages'
                : `Messages to and from ${selected}`
            }
            aside={
              <>
                {task !== null && (
                  <Button
                    variant="outline"
                    size="xs"
                    aria-label={`task ${task} ×`}
                    onClick={() => {
                      setTask(null);
                    }}
                  >
                    <span className="block max-w-40 truncate font-mono">
                      task {task}
                    </span>
                    <XIcon aria-hidden />
                  </Button>
                )}
                <span>
                  Showing {shown.length} of {view.messages.length}, newest first
                </span>
              </>
            }
            flush
          >
            {shown.length === 0 ? (
              <Empty title="No message matches.">
                Choose another agent or task, or none.
              </Empty>
            ) : (
              <ol className="divide-y divide-border">
                {shown.map(message => (
                  <Message key={message.seq} message={message} go={go} />
                ))}
              </ol>
            )}
          </Section>
        </>
      )}
    </Page>
  );
}
