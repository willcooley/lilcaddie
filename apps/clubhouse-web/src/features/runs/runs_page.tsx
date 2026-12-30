import {Empty, Section} from '@lilcaddie/ui';
import {ActivityIcon} from 'lucide-react';
import type {ReactElement} from 'react';

import {PageFrame, Shown} from '../../components/page_parts.js';
import {ShowMore, useMore} from '../../components/show_more.js';
import {useAsked} from '../../hooks/asked.js';
import {useClubhouse, useStanding} from '../../hooks/clubhouse.js';
import {howToLink} from '../../lib/role_words.js';
import {RUNS} from '../../routing/addresses.js';

import {REPOSITORY_COLUMN, RunRows, withMoreRuns} from './run_parts.js';

const LIST = 'runs';

function WhatARunIs(): ReactElement {
  return (
    <div className="flex flex-col gap-2">
      <p>
        A run is one piece of work done through lilcaddie. Its mark says how far
        the record of it can be trusted.
      </p>
      <p>
        Its outcome says where the work stood when its record was sent: still
        going, waiting for a person, or ended, and how.
      </p>
    </div>
  );
}

function NoRuns(): ReactElement {
  const {caller} = useStanding();
  return (
    <Section>
      <Empty
        icon={<ActivityIcon aria-hidden className="size-5" />}
        title="No run has been received yet."
      >
        <p>
          {howToLink(caller?.role, 'a checkout')}; each run done in it is listed
          here once it ends.
        </p>
      </Empty>
    </Section>
  );
}

export function RunsPage(): ReactElement {
  const {api} = useClubhouse();
  const list = useAsked(LIST, () => api.runsEverywhere());
  const more = useMore(
    LIST,
    () => api.runsEverywhere(list.value?.next ?? undefined),
    page => {
      list.change(withMoreRuns(page));
    }
  );
  return (
    <PageFrame title={RUNS.name} help={<WhatARunIs />}>
      <Shown asked={list} loading="Loading the list of runs…">
        {({runs, next}) => (
          <>
            {runs.length > 0 ? (
              <RunRows runs={runs} second={[REPOSITORY_COLUMN]} />
            ) : (
              <NoRuns />
            )}
            <ShowMore things="runs" next={next} more={more} />
          </>
        )}
      </Shown>
    </PageFrame>
  );
}
