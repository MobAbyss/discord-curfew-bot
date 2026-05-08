const { Client, GatewayIntentBits, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const cron = require('node-cron');
const http = require('http');

// Servidor HTTP keep-alive (obrigatório pra Hostinger não matar o processo)
const PORT = process.env.PORT || 3000;
http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('🤖 Bot de Toque de Recolher — Online!');
}).listen(PORT, () => {
  console.log(`🌐 Servidor HTTP rodando na porta ${PORT}`);
});

// Lê as configurações das variáveis de ambiente (Railway/Render)
const config = {
  token: process.env.DISCORD_TOKEN,
  guildId: process.env.GUILD_ID,
  logChannelId: process.env.LOG_CHANNEL_ID,
  announcementChannelId: process.env.ANNOUNCEMENT_CHANNEL_ID,
  curfewChannels: process.env.CURFEW_CHANNELS ? process.env.CURFEW_CHANNELS.split(',').map(id => id.trim()) : [],
  timezone: process.env.TIMEZONE || 'America/Boa_Vista',
  curfewStartHour: parseInt(process.env.CURFEW_START_HOUR || '0'),
  curfewEndHour: parseInt(process.env.CURFEW_END_HOUR || '6'),
};

// Validação básica
if (!config.token) {
  console.error('❌ DISCORD_TOKEN não definido! Configure a variável de ambiente.');
  process.exit(1);
}
if (!config.guildId) {
  console.error('❌ GUILD_ID não definido! Configure a variável de ambiente.');
  process.exit(1);
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

client.once('ready', () => {
  console.log(`✅ Bot online como ${client.user.tag}`);
  console.log(`⏰ Recolher: ${config.curfewStartHour}:00 → ${config.curfewEndHour}:00 (${config.timezone})`);
  console.log(`📋 Canais configurados: ${config.curfewChannels.length}`);
  agendarRecolher();
});

// Aplica ou remove restrições nos canais
async function setChannelPermissions(locked) {
  const guild = await client.guilds.fetch(config.guildId);
  const everyone = guild.roles.everyone;
  const resultados = [];

  for (const channelId of config.curfewChannels) {
    try {
      const channel = await guild.channels.fetch(channelId);

      if (!channel) {
        resultados.push(`⚠️ Canal não encontrado: \`${channelId}\``);
        continue;
      }

      await channel.permissionOverwrites.edit(everyone, {
        SendMessages: locked ? false : null,
        CreatePublicThreads: locked ? false : null,
        SendMessagesInThreads: locked ? false : null,
        AddReactions: locked ? false : null,
      });

      resultados.push(`${locked ? '🔒' : '🔓'} <#${channelId}> — ${locked ? 'bloqueado' : 'liberado'}`);
      console.log(`${locked ? '🔒' : '🔓'} Canal ${channel.name} ${locked ? 'bloqueado' : 'liberado'}`);

    } catch (err) {
      resultados.push(`⚠️ Erro em \`${channelId}\`: ${err.message}`);
      console.error(`Erro no canal ${channelId}:`, err.message);
    }
  }

  return resultados;
}

// Envia mensagem de aviso e log
async function enviarAviso(locked, resultados) {
  try {
    const guild = await client.guilds.fetch(config.guildId);

    // Mensagem de aviso no canal geral
    if (config.announcementChannelId) {
      const announcementCh = await guild.channels.fetch(config.announcementChannelId);
      const embed = new EmbedBuilder()
        .setColor(locked ? 0xFF4444 : 0x44DD88)
        .setTitle(locked ? '🌙 Toque de Recolher Ativado' : '☀️ Toque de Recolher Encerrado')
        .setDescription(
          locked
            ? `Os canais de texto foram **temporariamente restringidos** para proteger o servidor enquanto os administradores estão ausentes.\n\n🕐 Os canais serão liberados às **${config.curfewEndHour}:00**.`
            : `Bom dia! Os canais de texto foram **liberados**. O servidor está ativo novamente! 🎉`
        )
        .setFooter({ text: 'Sistema de Proteção Automática' })
        .setTimestamp();

      await announcementCh.send({ embeds: [embed] });
    }

    // Log detalhado no canal de logs
    if (config.logChannelId) {
      const logCh = await guild.channels.fetch(config.logChannelId);
      const logEmbed = new EmbedBuilder()
        .setColor(locked ? 0xFF8800 : 0x0088FF)
        .setTitle(`📋 Log: ${locked ? 'Recolher ativado' : 'Recolher desativado'}`)
        .setDescription(resultados.length > 0 ? resultados.join('\n') : 'Nenhum canal configurado.')
        .setFooter({ text: `Horário: ${new Date().toLocaleString('pt-BR', { timeZone: config.timezone })}` })
        .setTimestamp();

      await logCh.send({ embeds: [logEmbed] });
    }

  } catch (err) {
    console.error('Erro ao enviar aviso:', err.message);
  }
}

// Agenda os horários de ativar/desativar
function agendarRecolher() {
  const startHour = config.curfewStartHour;
  const endHour = config.curfewEndHour;

  // Ativa o recolher
  cron.schedule(`0 ${startHour} * * *`, async () => {
    console.log(`\n🔒 [${new Date().toLocaleString('pt-BR')}] Ativando toque de recolher...`);
    const resultados = await setChannelPermissions(true);
    await enviarAviso(true, resultados);
    console.log('✅ Recolher ativado!\n');
  }, { timezone: config.timezone });

  // Desativa o recolher
  cron.schedule(`0 ${endHour} * * *`, async () => {
    console.log(`\n🔓 [${new Date().toLocaleString('pt-BR')}] Desativando toque de recolher...`);
    const resultados = await setChannelPermissions(false);
    await enviarAviso(false, resultados);
    console.log('✅ Recolher desativado!\n');
  }, { timezone: config.timezone });

  console.log(`✅ Agendamentos criados com sucesso!`);
}

// Mantém o processo vivo em caso de erros não tratados
process.on('unhandledRejection', (err) => {
  console.error('Erro não tratado:', err.message);
});

client.login(config.token);
