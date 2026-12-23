import { failure, fields, keyedDigest, securityConfig, uuid } from './security.mjs'

const inbox = '/api/v1/admin/chat'
const pageSize = 30
const messageText = maxLength => ({ type:'string',maxLength,pattern:'\\S' })

export function enableChat(app,pool,guard) {
  const read = guard('chat.read')
  const {key} = securityConfig()
  app.post('/api/v1/chat/mensajes',{schema:{body:fields({
    name:messageText(80),message:messageText(500),
  })}},async (req,reply) => {
    const {name,message} = req.body
    if (name.includes('\x00') || message.includes('\x00')) throw failure(400,'Revisa el nombre y el mensaje.')
    const bucket = keyedDigest(key,'rate-limit','cabina:' + req.ip)
    const result = await pool.query(`
      WITH allowance AS (
        INSERT INTO auth_rate_limits (key,attempts,expires_at)
        VALUES ($1,1,now() + interval '5 minutes')
        ON CONFLICT (key) DO UPDATE SET
          attempts=CASE WHEN auth_rate_limits.expires_at<=now() THEN 1
                        ELSE LEAST(auth_rate_limits.attempts+1,31) END,
          expires_at=CASE WHEN auth_rate_limits.expires_at<=now() THEN excluded.expires_at
                          ELSE auth_rate_limits.expires_at END
        RETURNING attempts
      )
      INSERT INTO radio_chat_messages (sender_name,message)
      SELECT $2,$3 FROM allowance WHERE attempts<=30
    `,[bucket,name.trim(),message.trim()])
    if (!result.rowCount) throw failure(429,'Se alcanzó el límite de mensajes. Intenta más tarde.')
    return reply.code(201).send({ received:true })
  })

  app.get(inbox,{preHandler:read,schema:{querystring:fields({before:uuid},[])}},async req => {
    const {rows} = await pool.query(`
      SELECT m.id,m.sender_name AS name,m.message,m.sent_at AS "sentAt",m.read_at AS "readAt"
      FROM radio_chat_messages m
      WHERE $1::uuid IS NULL OR (m.sent_at,m.id) <
        (SELECT sent_at,id FROM radio_chat_messages WHERE id=$1)
      ORDER BY m.sent_at DESC,m.id DESC LIMIT $2
    `,[req.query.before ?? null,pageSize + 1])
    return { messages:rows.slice(0,pageSize),next:rows.length > pageSize ? rows[pageSize-1].id : null }
  })

  app.put(inbox + '/:id/lectura',{preHandler:read,schema:{params:fields({id:uuid})}},async (req,reply) => {
    const result = await pool.query('UPDATE radio_chat_messages SET read_at=COALESCE(read_at,now()) WHERE id=$1',
      [req.params.id])
    if (!result.rowCount) throw failure(404,'Mensaje no encontrado.')
    return reply.code(204).send()
  })
}
