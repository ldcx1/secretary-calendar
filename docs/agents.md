# Use it with an agent

![The week inside Hermes](week.png)

In a chat: "What is on Saturday?", "Find a time for the kitchen lamp", "Move all of Friday to next week", "I am at the lake from 14 to 28
January". The agent has
six tools: `calendar_show`, `calendar_tasks`, `calendar_task`, `calendar_plan`, `calendar_change`, `calendar_undo`.
It proposes, and the proposal waits in the calendar. In the settings of a list you can permit agents to write directly
into this list. That is off at the start. No tool deletes. Where you are has no list, so a change of your places always waits for
your yes.

## The boards of the agents

The calendar shows the Kanban boards of Hermes and holds no copy of them. The board stays the place of the cards, the calendar the
place of your time.

- **Runs** are thin lines at the hours when an agent worked. Many short ones are one line, "6 runs". They are not your time:
  "Plan" and "overlaps" do not count them. A click shows the result. The switch is in the settings, at "Calendar".
- **A planned start** is a dashed line. Pull it to another hour. "Assign", "Do it" can give a start too, for example tonight
  at 02:00.
- **"Waits for you"** in the panel at the side has the cards with a question, the cards that an agent gave up, and the reviews
  that no agent does. Pull one to an hour, and you have a task "Look at: …". You answer on the board.
- **A task with a card** shows what the card does, and the last lines of its result. A tick on the task leaves the card alone. When
  you remove the task, the calendar asks if the card must stop too.
- **On the board,** a card that belongs to a task with a time has a small label, "Thu 14:00".
- **Which boards:** all boards of this Hermes, until you choose some in the settings, at "Agents". A reminder for a card that
  waits is there too. It is off at the start, because Hermes can send you this itself.

No task goes to a board by itself: a card there starts an agent. Hermes has no address for one card, so "Open the board" opens
the page of the board. That page is the plugin "Kanban" of Hermes. Without it, the rest of this part works.

## Discuss

The button is on each task, event, habit, special day and proposal, and in "Plan" for the whole week. One entry has one talk.
Close it and come back: it is the same. The talk is a normal chat of Hermes, so you find it in the list of chats too.
"Delete this talk" removes it in both places.

- With each question the agent gets the entry, the days around it, your free hours and your places. You do not explain them.
- In a talk the agent only proposes, also in a list where agents may write. A new proposal replaces the one before. When a proposal has
  more words than fit into the talk, the button is "Details" and not "Accept": you see all of it before you say yes.
- **The secretary** is the default agent of Hermes. In the settings, at "Agents", you choose another one.
- In a talk the agent has all the tools that it has in a chat, so it can know more than the calendar. For example, a server
  with your health data (MCP) lets it answer "I slept badly. What do I move?":

```bash
hermes -p <agent> mcp add health --url <address of the server>
```

> **An agent with private data should have no web and no terminal.** A text that somebody sent you, for example an
> invitation, can try to give it orders. Without a way out, the agent cannot give your data away. Make a separate agent for it:
> `hermes profile create secretary`, install the calendar there, take the other tools away with `hermes -p secretary tools`,
> and choose it in the settings, at "Agents".

## More than one agent

There is one calendar for all agents. The page always works. An agent can use the tools only where the plugin is
installed. For another agent:

```bash
hermes -p <agent> plugins install https://github.com/ldcx1/secretary-calendar --enable
```

With the setting `kanban.dispatch_profiles`, Hermes gives cards only to the agents in this list. "Assign" then offers only them and
the default agent.

## An AI that is not in Hermes

An AI program on your desktop can have the same tools: [An AI over MCP](mcp.md). It proposes too.

## Without a Kanban board, without a model

"Do it" needs the Kanban board of Hermes. Without it, the choice is off and says why. "Assign" and "Discuss" need a model. All the
rest works without a model, also "Plan": the times come from fixed rules, not from a model.

With the setting `plugins.isolation: host` of Hermes, the page works, and "Assign" gets no answer: Hermes 1.0.8 then refuses its
model to work that goes on after a request.
