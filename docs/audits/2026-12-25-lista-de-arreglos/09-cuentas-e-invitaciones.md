# Cuentas, invitaciones y alta de la empresa

19 arreglos. Volver a la [lista general](../2026-12-25-lista-de-arreglos.md) o al [índice por archivo](por-archivo.md).

Sin prueba propia, hay que mirarlos a mano al unir: CTA-16.

### CTA-01

- **Fallaba:** La empresa podía quedarse sin ninguna cuenta de administración activa.
- **Ahora:** Siempre queda al menos una: la última no se puede apagar, cambiar de puesto ni borrar.
- **Archivos:** ninguno de la app
- **Base de datos:** `20261224014000_account_guards.sql`: Función keep_an_active_admin y disparador trg_keep_an_active_admin en users: rechazan el cambio o el borrado que deja a la empresa sin ninguna cuenta de administración activa.
- **La vigila:** `supabase/tests/security/99_admin_accounts.sql` «cannot deactivate every admin at once», «the last admin cannot deactivate themselves», «server: cannot delete the last admin while there are other users»
- **Cambios:** `f6328907`

### CTA-02

- **Fallaba:** La ficha de una persona podía enseñar un correo distinto del de su cuenta.
- **Ahora:** El correo de la ficha es siempre el de la cuenta con la que entra.
- **Archivos:** ninguno de la app
- **Base de datos:** `20261224014000_account_guards.sql`: Función guard_user_changes: al crear la ficha en users, email se toma de la cuenta y no de lo que mande la pantalla; `20261224045000_invitation_links.sql`: Vuelve a definir guard_user_changes con esa misma regla, junto con los enlaces de invitación; `20261224100000_manager_unlinks_own_orchard_only.sql`: Vuelve a definir guard_user_changes con esa misma regla: es la versión que queda.
- **La vigila:** `supabase/tests/security/99_admin_accounts.sql` «cannot register the profile with someone else''s email»
- **Cambios:** `f6328907`, `b5479c7a`, `436a0ed5`

### CTA-03

- **Fallaba:** Recursos humanos podía cerrar o volver a abrir la cuenta de alguien de administración.
- **Ahora:** Eso solo lo hace otra cuenta de administración, y en la lista de recursos humanos ese control sale apagado.
- **Archivos:** `src/components/views/hhrr/EmployeesTab.tsx`
- **Base de datos:** `20261224014000_account_guards.sql`: Función guard_user_changes sobre users: is_active de una cuenta de administración solo lo cambia otra cuenta de administración; `20261224100000_manager_unlinks_own_orchard_only.sql`: Vuelve a definir guard_user_changes con esa misma regla: es la versión que queda.
- **La vigila:** `supabase/tests/security/99_admin_accounts.sql` «cannot deactivate an admin», «cannot reactivate a dismissed admin», «cannot deactivate an admin through the staff list»; `src/components/views/hhrr/EmployeesTab.test.tsx` «does not let HR change the status of an admin (only another admin can)»
- **Al unir:** guard_user_changes se vuelve a definir en `20261224014000`, `20261224035000` ([BDD-06](10-permisos-y-servidor.md#bdd-06)), `20261224045000` ([CTA-02](09-cuentas-e-invitaciones.md#cta-02)) y `20261224100000`: la buena es la última.
- **Cambios:** `f6328907`, `436a0ed5`

### CTA-04

- **Fallaba:** Las invitaciones para cuentas de administración no estaban separadas de las que gestiona RR. HH.
- **Ahora:** Solo administración puede verlas, reenviarlas o anularlas.
- **Archivos:** ninguno de la app
- **Base de datos:** `20261224022000_admin_invitations_admin_only.sql`: Política «Admin and HR manage invitations» de allowed_registrations: RR. HH. gestiona todas las invitaciones menos las de administración.
- **La vigila:** `supabase/tests/security/97_invitations.sql` «cannot see a pending admin invitation», «cannot resend an admin invitation», «cannot revoke an admin invitation»
- **Cambios:** `b333d562`

### CTA-05

- **Fallaba:** El alta de la primera empresa no comprobaba bien si la instalación ya estaba en uso.
- **Ahora:** Si hay algún huerto, aunque esté archivado, o alguna cuenta de administración, el alta queda cerrada.
- **Archivos:** `supabase/functions/_shared/installation.ts`, `supabase/functions/provision-orchard/index.ts`
- **Base de datos:** no cambia
- **La vigila:** `supabase/functions/_shared/installation.test.ts` «stays set up when every orchard is archived», «stays set up while an admin account exists, active or not», «fails instead of opening the sign-up when %s cannot be read»
- **Al unir:** installation.ts es nuevo. create_first_company (`74aa2e45`, [CTA-13](09-cuentas-e-invitaciones.md#cta-13), [CTA-14](09-cuentas-e-invitaciones.md#cta-14)) repite la comprobación dentro de la base.
- **Cambios:** `b5e7f34a`

### CTA-06

- **Fallaba:** El registro de auditoría nunca guardaba quién había creado la empresa.
- **Ahora:** El alta de la empresa queda apuntada en el registro de auditoría.
- **Archivos:** `supabase/functions/_shared/installation.ts`, `supabase/functions/provision-orchard/index.ts`
- **Base de datos:** no cambia
- **La vigila:** `supabase/functions/_shared/installation.test.ts` «leaves a row that audit_logs accepts (the action is CUSTOM, the event has the name)»
- **Cambios:** `b5e7f34a`

### CTA-07

- **Fallaba:** El alta no comprobaba lo suficiente que quien se registraba era la persona invitada.
- **Ahora:** Cada invitación lleva un enlace de un solo uso, que vale 14 días y solo sirve para el correo invitado.
- **Archivos:** `src/components/auth/useInvitation.ts`, `src/components/auth/InvitationNotice.tsx`, `src/components/auth/RegisterForm.tsx`, `src/context/auth/registration.ts`, `src/services/registration.service.ts`, `src/repositories/invitations.repository.ts`, `src/components/common/invitations/InvitationsPanel.tsx`, `src/pages/Login.tsx`
- **Base de datos:** `20261224045000_invitation_links.sql`: Tabla allowed_registrations: columnas nuevas token_hash, claimed_by, claimed_at y has_link, con permisos por columna (la huella del enlace no se puede leer). Funciones nuevas create_invitation, resend_invitation, check_invitation(token) e invite_token_hash, y disparador trg_reset_invitation_claim. Desaparecen check_registration(email) y la política «Public check registration». Disparadores trg_claim_invitation_on_signup y trg_strip_invite_token en auth.users y auth.identities. guard_user_changes(): el perfil propio solo entra con la invitación que gastó esa cuenta.
- **La vigila:** `supabase/tests/security/99_invitation_links.sql` «nobody can ask by email whether someone is invited», «the token only works with the invited email», «the old link stops working», «the used link says so, without the email», «an invitation from before needs a new link»; `src/integration/registration-invitation.integration.test.tsx` «shows the invited email fixed, takes the link out of the address and gets in», «without a link there is no form, only what to do»; `src/components/common/invitations/InvitationsPanel.test.tsx` «an invitation from before the links says to send a new one»
- **Al unir:** Las migraciones `20261224045000` y `20261224046000` ([CTA-10](09-cuentas-e-invitaciones.md#cta-10)) antes que la app. Una versión antigua de la app ya no puede dar de alta a nadie, y las invitaciones pendientes de antes necesitan un enlace nuevo. El alta de antes (registerWithWhitelist, en authActions.ts) desaparece y no debe volver. Volver a generar src/types/database.types.ts. `ed4d8cd7` ([CTA-11](09-cuentas-e-invitaciones.md#cta-11), [CTA-12](09-cuentas-e-invitaciones.md#cta-12)) cambia después InvitationsPanel.tsx (doble toque y respuesta perdida). La versión de guard_user_changes() que queda es la de `20261224100000` ([CTA-02](09-cuentas-e-invitaciones.md#cta-02)), que conserva esta regla.
- **Cambios:** `b5479c7a`, `1506aa19`

### CTA-08

- **Fallaba:** Si se iba la señal a mitad del alta quedaba una cuenta con la que no se podía entrar nunca.
- **Ahora:** La cuenta y la ficha se crean juntas, un alta que quedó a medias se termina al volver a entrar y, si no se puede, la pantalla dice por qué.
- **Archivos:** `src/hooks/useAuthSession.ts`, `src/services/registration.service.ts`, `src/repositories/auth-context.repository.ts`, `src/context/auth/registration.ts`, `src/context/AuthContext.tsx`, `src/pages/Login.tsx`
- **Base de datos:** `20261224045000_invitation_links.sql`: create_invited_profile() y el disparador trg_create_profile_on_signup de auth.users crean la ficha en users junto con la cuenta. complete_registration() termina al entrar un alta que se quedó a medias (la versión que queda está en `20261224046000`, [CTA-10](09-cuentas-e-invitaciones.md#cta-10)).
- **La vigila:** `supabase/tests/security/99_invitation_links.sql` «the profile is there with the account: invited role and orchard, name typed by the person», «qc: the next sign-in creates the profile without the link»; `src/integration/registration-invitation.integration.test.tsx` «the profile step was lost: the next sign-in creates it, on any phone and without the link», «an account left half-made before this change gets in with a new link», «the signal drops while finishing the account: says so, and signing in again works», «signed in without a profile or invitation: says what to do, also after reopening», «the answer to the sign-up is lost: trying again leads to signing in, and it works»
- **Al unir:** registration.service.ts es un ayudante nuevo.
- **Cambios:** `b5479c7a`, `1506aa19`

### CTA-09

- **Fallaba:** Con la confirmación del correo encendida, la pantalla del alta se quedaba cargando para siempre.
- **Ahora:** Dice que hay que confirmar el correo y vuelve a la pantalla de entrar.
- **Archivos:** `src/context/AuthContext.tsx`, `src/context/auth/registration.ts`, `src/pages/Login.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/integration/registration-invitation.integration.test.tsx` «with email confirmation on it asks to confirm and does not stay loading»
- **Al unir:** Hace falta antes de encender la confirmación del correo (decisión 6 del registro de la revisión). signUp devuelve ahora { signedIn }.
- **Cambios:** `1506aa19`

### CTA-10

- **Fallaba:** Un enlace de invitación abierto con una cuenta que ya existía no pedía todas las comprobaciones.
- **Ahora:** Pide la contraseña propia de esa cuenta, quita un código de dos pasos puesto antes de tener ficha, y el enlace sigue valiendo hasta terminar.
- **Archivos:** `src/pages/Login.tsx`, `src/repositories/auth-context.repository.ts`, `src/services/registration.service.ts`
- **Base de datos:** `20261224046000_invitation_needs_own_password.sql`: complete_registration(): el enlace solo se gasta en una sesión abierta con la contraseña de la cuenta (si no, contesta password_needed); antes quita el código de dos pasos que hubiera, y con dos pestañas a la vez entran las dos.
- **La vigila:** `supabase/tests/security/99_invitation_links.sql` «but removes the 2FA someone else set up (with it the password cannot be changed)», «the link still works»; `src/integration/registration-invitation.integration.test.tsx` «signed in from a recovery email: asks for the own password before using the link»
- **Al unir:** Corrige la primera versión de los enlaces (`b5479c7a`, [CTA-07](09-cuentas-e-invitaciones.md#cta-07), [CTA-08](09-cuentas-e-invitaciones.md#cta-08)), que nunca estuvo en main. `20261224046000` sustituye la función complete_registration() de `20261224045000` ([CTA-07](09-cuentas-e-invitaciones.md#cta-07), [CTA-08](09-cuentas-e-invitaciones.md#cta-08)): las dos, en ese orden.
- **Cambios:** `5bd100d9`

### CTA-11

- **Fallaba:** Un doble toque al pedir un enlace de invitación creaba dos, y el primero, quizá ya copiado, dejaba de servir.
- **Ahora:** Un toque crea un solo enlace.
- **Archivos:** `src/components/common/invitations/InvitationsPanel.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/invitations/InvitationsPanel.test.tsx` «a double tap asks for one new link, not two (the second would cancel the first)»
- **Cambios:** `ed4d8cd7`

### CTA-12

- **Fallaba:** Si se perdía la respuesta al pedir un enlace de invitación, se podía copiar y mandar uno que ya no valía.
- **Ahora:** El enlace anterior ya no se puede copiar, y la invitación sale en la lista para mandar otro.
- **Archivos:** `src/components/common/invitations/InvitationsPanel.tsx`
- **Base de datos:** no cambia
- **La vigila:** `src/components/common/invitations/InvitationsPanel.test.tsx` «if the answer to a new link is lost, the previous one can no longer be copied», «if the answer to a new invitation is lost, it shows up in the list to send its link»
- **Cambios:** `ed4d8cd7`

### CTA-13

- **Fallaba:** La primera empresa se creaba en pasos sueltos: un fallo a mitad dejaba un huerto sin administración y el alta cerrada, y dos altas a la vez creaban dos empresas.
- **Ahora:** Se crea entera o no se crea, y de dos altas a la vez solo entra una.
- **Archivos:** `supabase/functions/provision-orchard/index.ts`
- **Base de datos:** `20261224071000_first_company_once.sql`: Función nueva create_first_company(...), que solo llama la función del servidor: comprueba que no hay ningún huerto ni cuenta de administración y crea de una vez el huerto, la ficha de administración y los ajustes de pago; dos altas a la vez pasan de una en una.
- **La vigila:** `src/test/edge/provision-orchard.test.ts` «is created in one step of the database», «someone else signed up at the same moment: refused, and the new account is removed», «only the answer was lost: the company exists, so its admin is kept»; `supabase/tests/security/99_two_people_at_once.sql` «the server cannot create a second company either», «cannot create a company by calling the database»
- **Al unir:** La migración antes que la función provision-orchard.
- **Cambios:** `74aa2e45`

### CTA-14

- **Fallaba:** Con un correo ya usado, o con el servidor de cuentas caído, el alta de la empresa enseñaba el texto técnico del servidor.
- **Ahora:** Dice que el correo ya tiene cuenta, o que el servidor no contestó, y qué hacer.
- **Archivos:** `supabase/functions/provision-orchard/index.ts`, `src/services/onboarding.service.ts`
- **Base de datos:** `20261224071000_first_company_once.sql`: Hace falta: función create_first_company(), que llama provision-orchard. Sin ella el alta no termina.
- **La vigila:** `src/test/edge/provision-orchard.test.ts` «an email that already has an account is a 409, as GoTrue words it now», «the account server is down: try again, not a refusal», «refuses %s before creating anything»; `src/pages/OnboardingPage.test.tsx` «the server refuses it, in the language of the person: %s»
- **Al unir:** La app reconoce por sus palabras en inglés que el correo ya tiene cuenta y que la empresa ya está creada, y por el número (5xx o 429) que el servidor no contestó o que hubo demasiados intentos (REFUSED, en onboarding.service.ts, `4fbbcffa`): si cambian esas palabras o esos números en la función, cambia también esa lista.
- **Cambios:** `74aa2e45`, `4fbbcffa`

### CTA-15

- **Fallaba:** Un toque sin querer en la lista de usuarios dejaba a alguien sin acceso o le cambiaba el rol.
- **Ahora:** Antes pregunta, con el nombre de la persona y los dos roles, y si no se guarda lo dice en el idioma de la app.
- **Archivos:** `src/pages/admin/AdminUsersTab.tsx`, `src/hooks/useAdmin.ts`, `src/services/admin.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/pages/admin/AdminUsersTab.test.tsx` «deactivating asks with the name, and sends nothing if the answer is no», «changing the role asks with the name and both roles; no leaves the old one»; `src/hooks/useAdmin.test.ts` «a change that was not saved is said in the language of the app, with the name»
- **Al unir:** Desde `df3573c3`, cambiar el rol, desactivar y reactivar en admin.service.ts contestan null si se guardó, o el motivo si no; antes contestaban true si se guardó. admin.service.ts y useAdmin.ts van juntos: mezclar uno nuevo con uno viejo diría lo contrario de lo que pasó.
- **Cambios:** `26ea8189`, `df3573c3`

### CTA-16

- **Fallaba:** En un móvil, la pestaña Usuarios de administración decía dos veces el puesto de cada persona.
- **Ahora:** Sale una sola vez.
- **Archivos:** `src/pages/admin/AdminUsersTab.tsx`
- **Base de datos:** no cambia
- **La vigila:** sin prueba propia. Es solo el aspecto en una pantalla estrecha y ninguna prueba lo mira.
- **Cambios:** `bbd80fcb`

### CTA-17

- **Fallaba:** Buscar a alguien como «Apellido, Nombre» o con tildes no encontraba a nadie.
- **Ahora:** Encuentra a la persona en cualquier orden, con o sin tildes, mayúsculas o espacios de más.
- **Archivos:** `src/utils/searchText.ts`, `src/hooks/useAdmin.ts`, `src/repositories/admin.repository.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/hooks/useAdmin.test.ts` «finds a person by surname, name and accents (limits-7)»; `src/utils/searchText.test.ts` «finds a person whatever the spaces, accents, capitals or order»; `src/repositories/batch-repos.test.ts` «getAllUsers search: one filter per word, commas and wildcards are plain text»
- **Al unir:** searchText.ts es un ayudante nuevo que usan también las demás búsquedas (`a2261c88`, [TXT-21](14-textos-e-idiomas.md#txt-21)).
- **Cambios:** `26ea8189`

### CTA-18

- **Fallaba:** Al desactivar o cambiar la única cuenta de admin activa, o la propia, la app decía que se probara otra vez, y repetirlo nunca sirve.
- **Ahora:** Dice qué hacer: antes, dar el rol de admin a otra persona, o pedírselo a otro admin.
- **Archivos:** `src/hooks/useAdmin.ts`, `src/services/admin.service.ts`
- **Base de datos:** `20261224014000_account_guards.sql`: La necesita aunque la creó `f6328907` ([CTA-01](09-cuentas-e-invitaciones.md#cta-01), [CTA-02](09-cuentas-e-invitaciones.md#cta-02), [CTA-03](09-cuentas-e-invitaciones.md#cta-03)): función keep_an_active_admin y disparador trg_keep_an_active_admin de la tabla users, que rechazan con LAST_ADMIN el cambio que dejaría a la empresa sin ninguna cuenta de admin activa. Sin ella, ese motivo no llega nunca.
- **La vigila:** `src/hooks/useAdmin.test.ts` «%s: says what to do instead of trying again»
- **Al unir:** useAdmin.ts reconoce el motivo por las palabras del servidor: LAST_ADMIN, de la base (`f6328907`, [CTA-01](09-cuentas-e-invitaciones.md#cta-01), [CTA-02](09-cuentas-e-invitaciones.md#cta-02), [CTA-03](09-cuentas-e-invitaciones.md#cta-03)), y «your own account», de la función manage-admin.
- **Cambios:** `df3573c3`

### CTA-19

- **Fallaba:** La página para crear la primera cuenta de la empresa estaba en inglés, rechazaba la contraseña hasta tres veces, una por cada cosa que faltaba, y mandaba a «Ajustes» a cambiar el número de filas, que ahí solo se ve.
- **Ahora:** Sale en el idioma de la persona, dice de una vez todo lo que pide la contraseña y manda a «Estructura del huerto».
- **Archivos:** `src/pages/OnboardingPage.tsx`, `src/services/onboarding.service.ts`
- **Base de datos:** no cambia
- **La vigila:** `src/pages/OnboardingPage.test.tsx` «%s: nothing stays in English in any step», «says what is missing before going on», «tells where the number of rows is changed: «Settings» only shows it»; `src/services/__tests__/onboarding.service.test.ts` «rejects password without uppercase»
- **Al unir:** onboarding.service.ts devuelve la clave de la frase (errorKey) y la página la escribe. Lo que contesta el servidor con un correo ya usado, o si no contesta, está en su propia fila (`74aa2e45`, [CTA-14](09-cuentas-e-invitaciones.md#cta-14)).
- **Cambios:** `4fbbcffa`, `a3680ec1`
