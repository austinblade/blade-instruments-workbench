# Accounts

The model providers the Host is signed in to, and signing in to them. One
set for the whole Host: every Session's Agent uses the same Accounts.

## Language

**Model Provider**:
A company or service whose models an Agent can use: Anthropic, OpenAI,
GitHub Copilot. The Agent Runtime says which it knows, how each is signed
in to, and which are **popular** (offered before the rest).
_Avoid_: vendor, backend, provider (alone), model (the provider's product)

**Missing app**:
An app on the Host a Model Provider needs, which isn't installed: Claude
Code for the Claude Code provider. Until it is installed, the Model
Provider can't be signed in to, and Accounts says what to install.
_Avoid_: dependency, requirement, unavailable

**Claude Code**:
The Model Provider whose models run through Anthropic's Claude Code on
the person's Claude subscription (adr/0012). It is signed in to through
Claude Code's own login, kept for the Host alone, and needs Claude Code
installed.
_Avoid_: claude bridge (pi's package for it), Claude subscription
(that's what it bills)

**Account**:
A Model Provider the Host is signed in to, and the Method it was signed in
by. There is at most one per Model Provider. Signing out removes it.
_Avoid_: login, auth, user (the workbench has no users)

**Sign-in**:
Getting an Account: a Model Provider and a Method, and what the Method asks
of the person on the way (its **steps**). It ends **signed in**, **failed**
or **cancelled**. The Client that starts one follows it; if that Client
goes, the Sign-in is cancelled.
_Avoid_: login, auth flow, OAuth

**Method**:
How a Sign-in proves who the person is:
- **API key**: the person pastes a key;
- **browser**: the provider's page opens, and the person signs in there.
  Some ask them to paste a code back;
- **device code**: the person enters a short code on the provider's site.
_Avoid_: auth type, OAuth (that's the browser and device code Methods),
subscription

**Credential**:
The secret an Account holds: an API key or a token. It stays on the Host,
in the Agent Runtime's keeping. No Host API read or push ever carries one;
a Client sends one only inside a Sign-in, and never gets it back.
_Avoid_: token (alone), secret (loosely), auth

## Relationships

- **Accounts → Agent Runtime: customer–supplier**, as Sessions is. The
  Agent Runtime keeps the Credentials and signs in; this context names
  things in the workbench's words and keeps the rule that no Credential
  crosses the Host API.
- **Accounts and Sessions never talk.** A new Account reaches a Session's
  Agent through the Agent Runtime: a waiting Agent picks it up at once, a
  working one when its Run settles. The Conversation doesn't change, and no
  Event says so.
