const LOG_LEVELS = {
  error: 'ERROR',
  warn: 'WARN',
  info: 'INFO',
  debug: 'DEBUG',
};

function formatLog(level, message, meta = {}) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...(Object.keys(meta).length > 0 ? { meta } : {}),
  };
  return JSON.stringify(entry);
}

export const logger = {
  info(message, meta) {
    console.log(formatLog(LOG_LEVELS.info, message, meta));
  },
  warn(message, meta) {
    console.warn(formatLog(LOG_LEVELS.warn, message, meta));
  },
  error(message, meta) {
    console.error(formatLog(LOG_LEVELS.error, message, meta));
  },
  debug(message, meta) {
    if (process.env.NODE_ENV !== 'production') {
      console.debug(formatLog(LOG_LEVELS.debug, message, meta));
    }
  },
};
