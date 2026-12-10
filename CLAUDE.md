# Project instructions

- Use TypeScript for application code.
- Keep this repository in setup/scaffold phase until feature work is requested.
- Do not add document upload, authentication, chat, or RAG behavior as part of
  setup-only changes.
- Keep real credentials in the ignored root `.env`; update `.env.example` with
  variable names and safe local-development defaults only.
- Keep user documents private. Any future document query must be scoped to the
  authenticated owner.
- For future answers, prefer a clearly stated lack of evidence over unsupported
  claims, and provide citations with document and page details.
- Verify changes using the narrowest applicable build or test command.

## AI setup notes

The initial `create-next-app` invocation rejected the nested destination before
creating it. Retrying with the same destination completed successfully; confirm
the requested folder exists before diagnosing a permission issue.
