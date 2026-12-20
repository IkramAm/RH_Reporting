import { generateReporting } from './reporting-export'
import type { ExportData } from './reporting-export'

type ExportRequest = { type: 'export'; data: ExportData }

const workerScope = self as unknown as { onmessage: ((event: MessageEvent<ExportRequest>) => void) | null; postMessage: (message: unknown, transfer?: Transferable[]) => void }

workerScope.onmessage = async event => {
  try {
    const buffer = await generateReporting(event.data.data)
    workerScope.postMessage({ type: 'done', buffer }, [buffer])
  } catch (error) {
    workerScope.postMessage({ type: 'error', message: error instanceof Error ? error.message : 'Génération du classeur impossible.' })
  }
}

export {}
