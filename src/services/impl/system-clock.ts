import {type IClock} from '../clock.port.js';

export class SystemClock implements IClock {
	public now(): Date {
		return new Date();
	}
}
