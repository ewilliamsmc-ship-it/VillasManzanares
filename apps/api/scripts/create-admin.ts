import { createInterface } from 'node:readline/promises';
import { loadConfig } from '../src/config/env.js';
import { openDatabase } from '../src/db/database.js';
import { prepareStaff } from '../src/modules/accounts/service.js';

// Crea un administrador directamente en la base. Con PGlite, detén antes la API.
const input = createInterface({ input: process.stdin, output: process.stdout });
const fullName = await input.question('Nombre completo: ');
const email = await input.question('Correo (Enter para omitir): ');
const phone = await input.question('Teléfono (Enter para omitir): ');
const password = await input.question('Contraseña (8 caracteres o más, se verá al escribir): ');
input.close();

try {
  const create = await prepareStaff({ fullName, role: 'admin', email, phone, password });
  const db = await openDatabase(loadConfig());
  try {
    // Como dueño de la base: todavía puede no existir ningún administrador.
    const staff = await db.asOwner(create);
    console.log(`Administrador creado: ${staff.fullName}`);
  } finally {
    await db.close();
  }
} catch (error) {
  const { issues, message } = error as { issues?: { message: string }[]; message: string };
  console.error(`No se creó: ${issues?.[0]?.message ?? message}`);
  process.exitCode = 1;
}
