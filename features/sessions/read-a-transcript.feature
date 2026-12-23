Feature: Read a Transcript
  An Agent answers in markdown: headings, lists, tables and code. I read
  its replies as they were meant to look, see what it thought without it
  getting in my way, copy what I need, and read back while it works.

  Not checked automatically:
    How a reply, a code block and thinking look, in light and dark.
    Reviewed on the design board ("Read a Transcript").

  Rule: The Agent's Messages read as markdown, and my Prompts as I typed them

    @web
    Scenario: A Message reads as markdown
      Given a Session whose Agent replied:
        """
        What changed
        ------------

        - **export.ts**: the rows are built once
        - `--help` mentions the flag

        | Flag   | Prints      |
        | ------ | ----------- |
        | --json | JSON lines  |
        """
      Then the Message has a heading "What changed"
      And the Message has a list of 2 items
      And the Message has a table with a row "--json", "JSON lines"

    @web
    Scenario: A Prompt reads as I typed it
      Given a Session I prompted with "rename **Ledger** to Book"
      Then my Prompt reads "rename **Ledger** to Book"

    @web
    Scenario: HTML in a Message is shown, never run
      Given a Session whose Agent replied "<img src=x onerror=alert(1)> done"
      Then the Message reads "<img src=x onerror=alert(1)> done"
      And the Message has no image

    @web
    Scenario: A code block takes its shape while it is written
      Given a Session whose Agent is writing "Here:\n```ts\nconst rows ="
      Then the Message has a code block "const rows ="

  Rule: Code is highlighted by its language, and copied whole

    @web
    Scenario: A code block is highlighted and labelled by its language
      Given a Session whose Agent replied with a "ts" code block "export const a = 1"
      Then the code block is labelled "ts"
      And the code block is highlighted

    @web
    Scenario: Code in a language the Workbench doesn't know shows plain
      Given a Session whose Agent replied with a "tally-script" code block "export rows"
      Then the code block is labelled "tally-script"
      And the code block is not highlighted

    @web
    Scenario: Copy takes a code block's code
      Given a Session whose Agent replied with a "ts" code block "export const a = 1"
      When I copy the code block
      Then the clipboard holds "export const a = 1"
      And the code block's Copy reads "Copied"

  Rule: A link opens outside the Workbench

    @desktop
    Scenario: A link in a Message opens in my browser
      Given a Session whose Agent replied "See [JSON Lines](https://jsonlines.org)"
      When I click the link "JSON Lines"
      Then Desktop opens "https://jsonlines.org" in my browser
      And the Workbench still shows the Session

  Rule: What the Agent thought is there to read, out of my way

    @host
    Scenario: The Agent's thinking is kept in its Conversation
      Given a Session whose Agent thinks "the rows are built in export.ts" and then replies "Done."
      Then its Conversation has the thinking "the rows are built in export.ts" before the Message "Done."

    @web
    Scenario: Thinking shows while the Agent thinks
      Given a Session whose Agent is thinking "the rows are built in export.ts"
      Then the Transcript shows "Thinking", open, reading "the rows are built in export.ts"

    @web
    Scenario: Thinking folds away once the Agent writes, saying how long it took
      Given a Session whose Agent is thinking "the rows are built in export.ts"
      When 14 seconds later the Agent writes "Done."
      Then the Transcript shows "Thought for 14s", folded

    @web
    Scenario: Folded thinking opens to read
      Given a Session whose Agent thought "the rows are built in export.ts" and replied "Done."
      When I open "Thought for 14s"
      Then it reads "the rows are built in export.ts"

  Rule: A Message, once written, is copied as its markdown

    @web
    Scenario: Copy takes a Message's markdown
      Given a Session whose Agent replied "Added **--json**."
      When I copy the Message
      Then the clipboard holds "Added **--json**."
      And the Message's Copy reads "Copied"

    @web
    Scenario: A Message being written has no Copy yet
      Given a Session whose Agent is writing "Added"
      Then the Message has no Copy

  Rule: The Transcript follows the newest, unless I am reading back

    @web
    Scenario: The newest stays in view while the Agent writes
      Given a long Session whose Agent is writing
      When the Agent writes more
      Then the newest of the Transcript is in view

    @web
    Scenario: Reading back stops the following
      Given a long Session whose Agent is writing
      When I scroll up the Transcript
      And the Agent writes more
      Then the Transcript stays where I scrolled
      And it offers "Latest"

    @web
    Scenario: Latest takes me to the newest, and following resumes
      Given a long Session whose Agent is writing
      And I have scrolled up the Transcript
      When I choose "Latest"
      And the Agent writes more
      Then the newest of the Transcript is in view
      And it no longer offers "Latest"

    @web
    Scenario: Scrolling back down to the newest no longer offers Latest
      Given I have scrolled back through a long Transcript
      When I scroll down to the end of the Transcript
      Then it no longer offers "Latest"

    @web
    Scenario: Sending a Prompt follows again
      Given I have scrolled back through a long Transcript
      When I send a Prompt
      Then the Transcript follows the newest again
