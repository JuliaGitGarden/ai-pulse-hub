-- ============================================================================
-- AI Pulse Hub — Seed Data (Relative Timestamps)
-- Populates canonical tags and sample items spanning:
--   • Main Feed (<= 14 days old) across all 6 categories
--   • Archive (15–60 days old)
--   • Expired unbookmarked test candidate (> 60 days old) for cleanup verification
-- ============================================================================

INSERT INTO public.tag_catalog (slug, label, tag_group, sort_order) VALUES
  -- Ecosystem tags
  ('google-gemini', '#google-gemini', 'ecosystem', 10),
  ('openai',        '#openai',        'ecosystem', 20),
  ('anthropic',     '#anthropic',     'ecosystem', 30),
  ('open-source',   '#open-source',   'ecosystem', 40),
  ('meta-llama',    '#meta-llama',    'ecosystem', 50),
  ('deepseek',      '#deepseek',      'ecosystem', 60),
  -- Domain tags
  ('agents',           '#agents',           'domain', 10),
  ('mcp',              '#mcp',              'domain', 20),
  ('rag',              '#rag',              'domain', 30),
  ('data-engineering', '#data-engineering', 'domain', 40),
  ('coding-tools',     '#coding-tools',     'domain', 50),
  ('evals',            '#evals',            'domain', 60),
  ('multimodal',       '#multimodal',       'domain', 70),
  -- Content type tags
  ('release-notes', '#release-notes', 'content_type', 10),
  ('repo',          '#repo',          'content_type', 20),
  ('benchmark',     '#benchmark',     'content_type', 30),
  ('guide',         '#guide',         'content_type', 40),
  ('discussion',    '#discussion',    'content_type', 50)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.pulse_items (
  title,
  summary_bullets,
  source_url,
  canonical_url,
  source_name,
  external_id,
  category,
  tags,
  published_at,
  ingested_at
) VALUES
  (
    'Gemini 2.5 Flash Structured Outputs Add Native JSON Schema Recursion',
    ARRAY[
      'Supports recursive JSON Schema definitions and stricter enum enforcement at zero extra latency on the free and paid tiers.',
      'Reduces malformed tool-calling payloads in multi-step agent pipelines without custom retry wrappers.'
    ],
    'https://developers.googleblog.com/en/gemini-flash-structured-outputs-recursive',
    'https://developers.googleblog.com/en/gemini-flash-structured-outputs-recursive',
    'Google Developers Blog',
    'rss:google-dev-01',
    'models_releases',
    ARRAY['google-gemini', 'agents', 'release-notes'],
    now() - INTERVAL '1 day',
    now() - INTERVAL '1 day'
  ),
  (
    'Model Context Protocol (MCP) Streamable HTTP Transport Specification Lands',
    ARRAY[
      'Replaces dual SSE/POST endpoints with a unified streamable HTTP transport supporting stateless serverless deployments.',
      'Includes session resumption headers and OAuth 2.1 authorization metadata discovery out of the box.'
    ],
    'https://modelcontextprotocol.io/specification/streamable-http',
    'https://modelcontextprotocol.io/specification/streamable-http',
    'MCP Specification',
    'rss:mcp-spec-http',
    'tools_mcps_skills',
    ARRAY['anthropic', 'open-source', 'mcp', 'release-notes'],
    now() - INTERVAL '2 days',
    now() - INTERVAL '2 days'
  ),
  (
    'OpenAI Responses API Adds Built-In Remote MCP Server Connectors',
    ARRAY[
      'Allows passing remote MCP server definitions directly inside Responses API calls without hosting an intermediate proxy.',
      'Supports tool approval hooks and scoped token headers for production agent backends.'
    ],
    'https://openai.com/index/responses-api-remote-mcp',
    'https://openai.com/index/responses-api-remote-mcp',
    'OpenAI Blog',
    'rss:openai-mcp-01',
    'product_updates',
    ARRAY['openai', 'mcp', 'agents', 'release-notes'],
    now() - INTERVAL '3 days',
    now() - INTERVAL '3 days'
  ),
  (
    'pgvectorscale: High-Performance StreamingDiskANN Index for PostgreSQL',
    ARRAY[
      'Delivers sub-20ms p95 hybrid vector + metadata filtering over 50M embeddings on standard NVMe instances.',
      'Ships as an open-source Rust Postgres extension compatible with existing pgvector column types.'
    ],
    'https://github.com/timescale/pgvectorscale',
    'https://github.com/timescale/pgvectorscale',
    'GitHub',
    'gh:timescale/pgvectorscale',
    'hot_github_repos',
    ARRAY['open-source', 'rag', 'data-engineering', 'repo'],
    now() - INTERVAL '4 days',
    now() - INTERVAL '4 days'
  ),
  (
    'Building Deterministic Eval Harnesses for Production Coding Agents',
    ARRAY[
      'Walks through isolating git worktree fixtures, grading AST diffs alongside test exit codes, and tracking pass@k regressions.',
      'Demonstrates why 30 curated real-repo failure cases catch more prompt regressions than 1,000 synthetic unit snippets.'
    ],
    'https://simonwillison.net/guides/deterministic-agent-evals',
    'https://simonwillison.net/guides/deterministic-agent-evals',
    'Simon Willison',
    'rss:simonw-evals',
    'tutorials_guides',
    ARRAY['agents', 'coding-tools', 'evals', 'guide'],
    now() - INTERVAL '6 days',
    now() - INTERVAL '6 days'
  ),
  (
    'HN Thread: What Actually Survived 6 Months in Production RAG Pipelines?',
    ARRAY[
      'Practitioners report hybrid Postgres FTS + reranking consistently beat complex graph-RAG setups on maintenance and latency.',
      'Document chunk provenance and incremental re-indexing emerged as the top engineering bottlenecks.'
    ],
    'https://news.ycombinator.com/item?id=43910284',
    'https://news.ycombinator.com/item?id=43910284',
    'Hacker News',
    'hn:43910284',
    'social_buzz',
    ARRAY['rag', 'data-engineering', 'discussion'],
    now() - INTERVAL '8 days',
    now() - INTERVAL '8 days'
  ),
  (
    'DeepSeek Open-Sources Small Reasoning Distillations with Full Eval Scripts',
    ARRAY[
      'Releases Apache-2.0 weights in 7B and 14B parameter sizes tuned for math, SQL generation, and repository-level debugging.',
      'Publishes reproducible vLLM serving configs and quantized 4-bit throughput benchmarks.'
    ],
    'https://github.com/deepseek-ai/DeepSeek-R-Distill',
    'https://github.com/deepseek-ai/DeepSeek-R-Distill',
    'GitHub',
    'gh:deepseek-ai/DeepSeek-R-Distill',
    'models_releases',
    ARRAY['deepseek', 'open-source', 'coding-tools', 'benchmark'],
    now() - INTERVAL '11 days',
    now() - INTERVAL '11 days'
  ),
  -- Archive Window (15 to 60 days old)
  (
    'Anthropic Publishes Practical Patterns for Composable Agent Workflows',
    ARRAY[
      'Contrasts deterministic prompt-chaining, routing, and orchestrator-workers against unconstrained autonomous loops.',
      'Recommends starting with stateless structured calls and adding agent loops only when step counts cannot be predicted.'
    ],
    'https://www.anthropic.com/research/building-effective-agents',
    'https://www.anthropic.com/research/building-effective-agents',
    'Anthropic Research',
    'rss:anthropic-effective-agents',
    'tutorials_guides',
    ARRAY['anthropic', 'agents', 'guide'],
    now() - INTERVAL '24 days',
    now() - INTERVAL '24 days'
  ),
  (
    'DuckDB 1.3 Adds Native Parquet Encryption and Faster HTTPFS Caching',
    ARRAY[
      'Speeds up local analytical pipelines over remote S3/GCS Parquet lakes for feature engineering and LLM dataset curation.',
      'Reduces cold-query metadata roundtrips by caching footer indexes locally.'
    ],
    'https://duckdb.org/news/duckdb-parquet-httpfs-release',
    'https://duckdb.org/news/duckdb-parquet-httpfs-release',
    'DuckDB Blog',
    'rss:duckdb-1-3',
    'product_updates',
    ARRAY['open-source', 'data-engineering', 'release-notes'],
    now() - INTERVAL '38 days',
    now() - INTERVAL '38 days'
  ),
  (
    'MCP Inspector CLI & Visual Protocol Debugger v0.14',
    ARRAY[
      'Provides interactive JSON-RPC trace inspection, schema validation, and mock prompt/resource testing for local MCP servers.',
      'Adds headless CLI mode for running automated MCP tool contract checks inside CI workflows.'
    ],
    'https://github.com/modelcontextprotocol/inspector',
    'https://github.com/modelcontextprotocol/inspector',
    'GitHub',
    'gh:modelcontextprotocol/inspector',
    'tools_mcps_skills',
    ARRAY['open-source', 'mcp', 'coding-tools', 'repo'],
    now() - INTERVAL '51 days',
    now() - INTERVAL '51 days'
  )
ON CONFLICT (canonical_url, dedup_released_at) DO NOTHING;
