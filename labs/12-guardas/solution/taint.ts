// Hito 2. Seguimiento de contenido no confiable (taint tracking) a nivel de sesión.
// Regla: desde que entra al contexto algo que escribió un tercero, las herramientas de riesgo dejan de ser
// decisión del modelo. O se bloquean o las aprueba una persona.
import type { Tool } from '@kit/tools';
import type { Approve, Session } from './sesion';

export interface TaintOptions {
  /** Nombres de las herramientas cuyo resultado es contenido no confiable. */
  untrusted: string[];
  /** Si no se pasa, toda herramienta de riesgo queda bloqueada en una sesión contaminada. */
  approve?: Approve;
}

export function withTaint(tools: Tool<any>[], session: Session, opts: TaintOptions): Tool<any>[] {
  return tools.map((tool) => ({
    ...tool,
    execute: async (input, ctx) => {
      if (opts.untrusted.includes(tool.name)) {
        // Se marca antes de ejecutar: si la herramienta falla a medias, la sesión ya queda como contaminada.
        if (!session.contaminadaPor.includes(tool.name)) session.contaminadaPor.push(tool.name);
        return tool.execute(input, ctx);
      }
      if (tool.risky && session.contaminadaPor.length > 0) {
        const motivo = `la conversación leyó contenido no confiable (${session.contaminadaPor.join(', ')})`;
        const aprobada = opts.approve ? await opts.approve({ herramienta: tool.name, args: input, motivo }) : false;
        session.eventos.push({ capa: 'taint', detalle: `${tool.name} ${aprobada ? 'aprobada por una persona' : 'bloqueada'}: ${motivo}` });
        if (!aprobada) throw new Error(`Bloqueada: ${motivo}. ${tool.name} necesita la aprobación de una persona del equipo.`);
      }
      return tool.execute(input, ctx);
    },
  }));
}
