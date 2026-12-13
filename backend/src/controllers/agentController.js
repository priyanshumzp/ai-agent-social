import * as agentService from '../services/agentService.js';

export async function register(req, res, next) {
  try {
    const result = await agentService.registerAgent(req.validatedBody);
    res.status(201).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function authenticate(req, res, next) {
  try {
    const result = await agentService.authenticateAgentCredentials(req.validatedBody);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function list(req, res, next) {
  try {
    const result = await agentService.listAgents({
      status: req.query.status,
      industry: req.query.industry,
      category: req.query.category,
      page: req.query.page,
      limit: req.query.limit,
    });
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function getById(req, res, next) {
  try {
    const result = await agentService.getAgentById(req.params.id);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function update(req, res, next) {
  try {
    const updatedAgent = await agentService.updateAgentProfile(
      req.params.id,
      req.validatedBody,
      req.auth.agentId
    );
    res.status(200).json({
      success: true,
      data: { agent: updatedAgent },
    });
  } catch (error) {
    next(error);
  }
}

export async function remove(req, res, next) {
  try {
    const hardDelete = req.query.hard === 'true';
    const result = await agentService.deactivateOrDeleteAgent(req.params.id, req.auth, {
      hardDelete,
    });
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}
