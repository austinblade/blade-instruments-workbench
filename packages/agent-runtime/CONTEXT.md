# Agent Runtime

Whatever runs Agents and keeps their Sessions, seen only through a port
(adr/0003).

## Language

**Agent Runtime**:
What runs Agents behind the port: opening, prompting and stopping Sessions,
streaming their Events, and saying which optional operations it supports.
It also keeps the Accounts its Agents use, and their Credentials, and signs
in and out (contexts/accounts).
_Avoid_: pi, backend, engine, provider (a model's)

**Adapter**:
One implementation of the Agent Runtime port. `adapters/pi` is the first.
_Avoid_: driver, connector, integration

**Contract Suite**:
The port's behaviour written as tests that take an Adapter. Every Adapter
passes it.
_Avoid_: integration tests

**Fake Runtime**:
An Adapter scripted in the workbench's words, for tests. It passes the
Contract Suite like any other.
_Avoid_: mock, stub
