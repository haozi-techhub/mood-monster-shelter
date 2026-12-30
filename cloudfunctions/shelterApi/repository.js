// The SDK's runTransaction retries all exceptions and logs them. Use explicit
// start/commit/rollback so business denials never retry or leak into SDK logs.
function cloudRepository(db) {
  const ref = (collection, id) => db.collection(collection).doc(id)
  return {
    async transaction(callback) {
      for (let attempt = 0; attempt < 3; attempt++) {
        const tx = await db.startTransaction()
        try {
          const value = await callback({
            async get(collection, id) {
              const value = (await tx.get(ref(collection,id))).data()
              if (value == null) return null
              if (Array.isArray(value)) return value[0] || null
              if (typeof value !== 'object') throw new Error('DATABASE_RESPONSE_INVALID')
              return Object.keys(value).length ? value : null
            },
            async set(collection, id, value) {
              const { _id, ...document } = value
              await tx.set(ref(collection,id), document)
            },
          })
          await tx.commit()
          return value
        } catch (error) {
          try { await tx.rollback() } catch { /* fail closed; never refund a reservation */ }
          if (error.code === 'DATABASE_TRANSACTION_CONFLICT' && attempt < 2) continue
          throw error
        }
      }
    },
  }
}
module.exports = { cloudRepository }
