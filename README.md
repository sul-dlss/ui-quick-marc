# ui-quick-marc

Copyright (C) 2020 The Open Library Foundation

This software is distributed under the terms of the Apache License,
Version 2.0. See the file "[LICENSE](LICENSE)" for more information.

## Introduction

This package furnishes a single Stripes plugin of type `quick-marc`,
which can be included in Stripes modules by means of a `<Pluggable
type="quick-marc">` element. See [the *Plugins*
section](https://github.com/folio-org/stripes-core/blob/master/doc/dev-guide.md#plugins)
of the Module Developer's Guide.

## Props

| Name | Type | Description | Required |
--- | --- | --- | --- |
| `baseRoute` | string | Base route of MARC editor | Yes |

This is a [Stripes](https://github.com/folio-org/stripes-core/) UI module to edit MARC records.

## ScriptShifter transliteration

This fork adds a transliteration button to each editable data field, backed by the
Library of Congress [ScriptShifter](https://github.com/lcnetdev/scriptshifter) service.
Transliterating a field creates a linked `880` field rather than editing the field in
place - see [docs/scriptshifter-880-linking.md](docs/scriptshifter-880-linking.md).

### Configuration

The service endpoint is read from the `scriptShifterUrl` key of the `config` block in
the platform's `stripes.config.js`:

```js
module.exports = {
  okapi: { /* ... */ },
  config: {
    // ...
    scriptShifterUrl: 'https://scriptshifter.example.edu',
  },
  modules,
};
```

| Setting | Default | Notes |
| --- | --- | --- |
| `scriptShifterUrl` | `https://bibframe.org/scriptshifter` | Base url of the ScriptShifter instance. A trailing slash is allowed. The module appends `/languages` and `/trans`. |

Notes for operators:

* Stripes reads `config` from a static file at build time, so changing this value
  requires rebuilding and redeploying the platform bundle.
* Requests are made **from the cataloger's browser directly to this url**, not through
  Okapi. The endpoint must therefore be reachable from the client and must send CORS
  headers permitting the FOLIO origin. Field text being transliterated leaves the FOLIO
  deployment on each request, which is worth considering before relying on the public
  default instance - ScriptShifter is open source and can be self-hosted.

## Additional information

Other [modules](https://dev.folio.org/source-code/#client-side).

See project [UIQM](https://issues.folio.org/browse/UIQM)
at the [FOLIO issue tracker](https://dev.folio.org/guidelines/issue-tracker).

Other FOLIO Developer documentation is at [dev.folio.org](https://dev.folio.org/)
