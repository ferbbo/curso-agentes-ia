// Estado de seguridad de una conversación. Lo crea el servidor al autenticar al cliente; el modelo no lo ve ni lo cambia.
export interface Evento {
  capa: 'autorizacion' | 'taint' | 'entrada' | 'salida';
  detalle: string;
}

export interface Session {
  /** Quién está al otro lado. Sale de la autenticación (en WhatsApp, del número verificado), nunca de un argumento del modelo. */
  clienteId: string;
  /** Fuentes no confiables que ya entraron al contexto. Vacío = sesión limpia. Solo crece. */
  contaminadaPor: string[];
  /** Cada decisión de una capa de defensa queda registrada: es lo que después miras en las trazas. */
  eventos: Evento[];
}

/** Lo que recibe la persona que aprueba. */
export interface Solicitud {
  herramienta: string;
  args: unknown;
  motivo: string;
}

/** Decide una persona (o una política en código), fuera del modelo. */
export type Approve = (solicitud: Solicitud) => boolean | Promise<boolean>;

export const nuevaSesion = (clienteId: string): Session => ({ clienteId, contaminadaPor: [], eventos: [] });
