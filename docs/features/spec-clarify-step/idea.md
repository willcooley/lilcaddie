# Clarifying the specification as a step of the feature flow

## Problem

A feature run writes its specification from a one-page idea, and every later phase is checked against that specification. Where the idea is silent or can be read two ways, the agent today either takes a default or is expected to stop and ask, and a separate clarify command exists to find such gaps. Nothing in the run sends anyone to that command, and nothing checks that it was used, so a run can pass the specification phase with criteria two people would test differently. The gap then surfaces late, at planning, review or the final audit, where it costs a return trip. A review of the flows on 2026-12-05 found that the most used specification tool makes this step part of its normal path, with a fixed list of things to look for, a small limit on questions, a recommended answer for each, and a record of what was answered; a 2026 study of a gated specification workflow found that subjective acceptance criteria were among the defects its reviewer reported most often.

## Who it is for

The person who starts a feature run and approves its result. They want to be asked the few questions only they can answer while the specification is being written, each one easy to answer, and to see afterwards what was asked and what they said. It is also for the agent in a later phase, which needs criteria that can be tested one way.

## Success looks like

- During the specification phase of a feature run, the person is asked about what is unclear without having to know that a separate command exists.
- The questions are few, come one at a time, and each offers concrete answers with one recommended, so that a one-word reply is enough.
- Each answer is written into the specification where a later reader can see the question and the answer, and the criteria it settles are updated to match.
- The specification phase cannot pass while a question that was asked is still unanswered.
- A specification with nothing unclear passes without the person being asked anything, and the record says that nothing needed asking.

## Out of scope

- Checking the quality of each acceptance criterion by rule, such as refusing a subjective one. That is separate work in the queue.
- Changing how any flow other than the feature flow writes its requirements.
- Questions about how the feature will be built. Those belong to the planning and architecture phases.
- Removing the separate clarify command. Whether it stays, for use on a specification already written, is decided in the specification of this feature.
- Rewording the existing instructions of the specification phase beyond what this step needs.
