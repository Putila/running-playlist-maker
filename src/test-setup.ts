/// <reference types="node" />
import '@testing-library/jest-dom'
import { createRequire } from 'node:module'

// gpxparser require()s jsdom-global, which under Node swaps the test window for a
// second, older jsdom and breaks environment teardown. The browser build of
// jsdom-global is a no-op; give the tests the same.
const require = createRequire(import.meta.url)
const jsdomGlobal = require.resolve('jsdom-global', { paths: [require.resolve('gpxparser')] })
require.cache[jsdomGlobal] = { exports: () => () => {} } as unknown as NodeJS.Module
// Components call useTranslation, which needs the singleton configured.
import './i18n/index.ts'
