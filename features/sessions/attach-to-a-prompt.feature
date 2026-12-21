Feature: Attach to a Prompt
  A Prompt can carry more than what I type: a screenshot to look at, a file
  to work from, or the name of a file in the Project for the Agent to read.
  The Agent gets an image as an image and a text file's text, and what I
  attached stays with the Prompt in its Transcript.

  Not checked automatically:
    How the Composer looks while a file is dragged over it, and its chips.
    A file dropped outside the Composer leaves the Workbench where it was.
    The + menu's file picker, which is the system's own.
    Reviewed on the design board ("A richer Composer").

  Rule: An image reaches the Agent as an image

    @host
    Scenario: The Agent sees an image attached to a Prompt
      Given a Session on a model that takes images
      When I prompt "What's wrong with this header?" with the image "header.png"
      Then the Agent receives "What's wrong with this header?" with the image "header.png"

    @host
    Scenario: An attachment is kept with its Prompt
      Given I prompted a Session "What's wrong with this header?" with the image "header.png"
      When the Host restarts
      Then the Session's Prompt "What's wrong with this header?" has the image "header.png"

    @host
    Scenario: A Prompt waiting for the Run keeps its image
      Given a Session whose Agent is working
      When I queue "This one too" with the image "footer.png"
      And the Run settles
      Then the Agent receives "This one too" with the image "footer.png"

    @web
    Scenario: Pasting an image attaches it
      Given a Session on a model that takes images
      When I paste the image "header.png" into the Composer
      Then the Composer has "header.png" attached, as an image

    @web
    Scenario: A model that doesn't take images doesn't get one
      Given a Session on "haiku-local", which doesn't take images
      When I paste the image "header.png" into the Composer
      Then nothing is attached
      And the Composer says "haiku-local doesn't take images. Choose another model, or describe it."

  Rule: A text file's text goes with the Prompt

    @host
    Scenario: The Agent reads an attached text file
      Given a Session
      When I prompt "Match this order" with the text file "expected.csv", holding "date,amount"
      Then the Agent receives "Match this order" with the file "expected.csv", holding "date,amount"

    @web
    Scenario: Dropping a text file attaches it
      Given a Session
      When I drop the text file "expected.csv" on the Composer
      Then the Composer has "expected.csv" attached, as text

    @web
    Scenario: A text file over 256 KB isn't attached
      Given a Session
      When I drop the text file "ledger.csv", of 300 KB, on the Composer
      Then nothing is attached
      And the Composer says "ledger.csv is 300 KB. Attach text files under 256 KB, or mention it with @."

    @web
    Scenario: A file that is neither text nor an image isn't attached
      Given a Session
      When I drop the file "dump.sqlite" on the Composer
      Then nothing is attached
      And the Composer says "dump.sqlite isn't a text file or an image, so it wasn't attached. Mention it with @ and the Agent can read it."

  Rule: What I attached is mine to take off until I send it

    @web
    Scenario: Remove takes an attachment off
      Given a Composer with "header.png" and "expected.csv" attached
      When I choose Remove on "header.png"
      Then the Composer has only "expected.csv" attached

    @web
    Scenario: Backspace in an empty Composer takes off the last attachment
      Given a Composer with "header.png" and "expected.csv" attached
      When I press Backspace in the empty Composer
      Then the Composer has only "header.png" attached

    @web
    Scenario: An attachment can be the whole Prompt
      Given a Composer with "header.png" attached
      When I send the Prompt
      Then the Session is prompted with the image "header.png" and no text

    @web
    Scenario: Stopped Prompts come back with their attachments
      Given a Session whose Agent is working
      And I queued "This one too" with the image "footer.png"
      When I stop the Run
      Then the Composer reads "This one too"
      And the Composer has "footer.png" attached, as an image

  Rule: The Transcript shows what a Prompt carried

    @web
    Scenario: A sent Prompt shows its attachments under its text
      Given a Session I prompted "Match this order" with "header.png" and "expected.csv"
      Then the Prompt "Match this order" shows "header.png", as an image, and "expected.csv", as text

    @web
    Scenario: A mention stands out in a sent Prompt
      Given a Session I prompted "Match the order in @src/columns.ts"
      Then the Prompt shows "@src/columns.ts" as a mention

  Rule: @ finds a file in the Project

    @host
    Scenario: A Project's files are found by name, best match first
      Given the Project "tally" holds "src/cli.ts", "docs/exporting.md", "test/export.test.ts" and "src/export.ts"
      When I look for "exp" in "tally"
      Then the files found are "src/export.ts", "docs/exporting.md" and "test/export.test.ts"

    @host
    Scenario: Files git ignores aren't found
      Given the Project "tally" is a git repository that ignores "dist/"
      And it holds "src/export.ts" and "dist/export.js"
      When I look for "export" in "tally"
      Then the files found are "src/export.ts"

    @web
    Scenario: Choosing a file writes its mention
      Given a Session in "tally", which holds "src/export.ts" and "test/export.test.ts"
      When I type "Look at @exp" in the Composer
      Then the Files list offers "src/export.ts" and "test/export.test.ts"
      When I choose "src/export.ts"
      Then the Composer reads "Look at @src/export.ts "

    @web
    Scenario: The keys choose from the Files list
      Given a Session in "tally", which holds "src/export.ts" and "test/export.test.ts"
      When I type "@exp" in the Composer
      And I press ArrowDown, then Enter
      Then the Composer reads "@test/export.test.ts "

    @web
    Scenario: Escape closes the Files list and keeps what I typed
      Given a Session in "tally", which holds "src/export.ts"
      When I type "@exp" in the Composer
      And I press Escape
      Then the Files list is closed
      And the Composer reads "@exp"

    @web
    Scenario: @ inside a word is just text
      Given a Session in "tally", which holds "src/export.ts"
      When I type "mail me@exp" in the Composer
      Then the Files list is closed

    @web
    Scenario: + offers a file in the Project
      Given a Session in "tally", which holds "src/export.ts"
      When I choose "A file in this Project" from the Composer's +
      Then the Composer reads "@"
      And the Files list offers "src/export.ts"
